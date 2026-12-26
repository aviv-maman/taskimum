import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "@playwright/test";
import { buildApi } from "../../src/app.ts";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { cleanup, cleanupSchedule } from "../../src/db/cleanup.ts";
import { connectDatabase, createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import { createOtpService } from "../../src/modules/auth/auth.service.ts";
import { accountKey } from "../../src/modules/auth/otp.ts";
import { hasDisposableDatabase } from "./disposable.ts";

const env = readEnv(testSettings());
const database = createDatabase({ ...env, DATABASE_POOL_MAX: 10 });
const pool = database.db.$client;
const control = connectDatabase(env.connection, "taskimum-tests");
const app = buildApi(env, database);
const otp = createOtpService(database.db, env);
const batch = randomUUID();

test.beforeAll(async () => {
  await database.initialize();
  test.skip(!(await hasDisposableDatabase(pool)), "Requires the isolated integration cluster");
  await app.ready();
});
test.afterAll(async () => {
  await Promise.all([app.close(), control.end()]);
});

// Time only the HTTP code exchange. Give cleanup an expired counter on each active email row.
async function prepareSignIns(round: number) {
  const messages: { code: string; email: string; intent: "sign-in" }[] = [];
  for (let i = 0; i < 20; i++) {
    const email = `${randomUUID()}@example.invalid`;
    await pool`insert into users(email,name,email_verified) values(${email},'Synthetic',true)`;
    const proof = await otp.issue(
      email,
      "sign-in",
      `198.51.100.${round + 1}`,
      requestBudget(new AbortController().signal, 0),
    );
    assert(proof?.kind === "sign-in");
    const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email);
    await pool`update otp_limits set failure_times=array[now()-interval '1 hour'] where scope='email' and identifier=${key}`;
    messages.push({ code: proof.code, email, intent: "sign-in" });
  }
  return async () => {
    const samples = await Promise.all(
      messages.map(async (payload) => {
        const start = performance.now();
        const response = await app.inject({
          headers: { origin: env.APP_URL },
          method: "POST",
          payload,
          url: "/api/v1/auth/sessions",
        });
        assert.equal(response.statusCode, 200);
        assert(response.headers["set-cookie"]);
        return performance.now() - start;
      }),
    );
    samples.sort((a, b) => a - b);
    return [9, 17, 18].map((i) => samples[i]?.toFixed(1)).join("/");
  };
}

async function remaining() {
  const [row] =
    await pool`select count(*)::int as count from security_events where request_id=${batch}`;
  return row?.count;
}

test("cleanup reports sign-in contention, repeated rollbacks and backlog recovery", async () => {
  const warmup = await prepareSignIns(0);
  await warmup();
  const baseline = await prepareSignIns(1);
  process.stdout.write(`Sign-in ms (20 parallel, median/p90/p95), idle: ${await baseline()}\n`);
  await pool`insert into security_events(request_id,event_type,outcome,created_at)
    select ${batch},'sign_in','success',now()-interval '31 days' from generate_series(1,20000)`;
  assert.equal(await remaining(), 20000);

  for (let attempt = 1; attempt <= 4; attempt++) {
    const blocked = attempt <= 3;
    const signIn = await prepareSignIns(attempt + 1);
    await control.begin(async (tx) => {
      if (blocked) {
        // Keep a conflicting delete uncommitted until cleanup hits its last statement's lock timeout.
        await tx`delete from security_events where id=(select id from security_events where request_id=${batch} limit 1)`;
      }
      const acquired = Promise.withResolvers<void>();
      let start = 0;
      let reserved = 0;
      let finished = 0;
      let outcome = "";
      const schedule = cleanupSchedule(async (notify) => {
        start = performance.now();
        try {
          outcome = await cleanup(pool, 30, () => {
            reserved = performance.now();
            notify();
            acquired.resolve();
          });
          return outcome;
        } catch (error) {
          if (error instanceof Error && "code" in error) outcome = String(error.code);
          throw error;
        } finally {
          finished = performance.now();
          acquired.resolve();
        }
      }, app.log);

      // Deliberately occupy the shared pool for 100 ms on the contended attempts.
      const held = blocked
        ? await Promise.all(Array.from({ length: 10 }, () => pool.reserve()))
        : [];
      schedule.start();
      try {
        if (blocked) {
          await delay(100);
          for (const connection of held) connection.release();
        }
        await acquired.promise;
        assert(reserved);
        if (blocked) {
          await test.expect
            .poll(
              async () => {
                const [row] =
                  await tx`select exists(select from pg_stat_activity where pg_backend_pid()=any(pg_blocking_pids(pid))) as waiting`;
                return row?.waiting;
              },
              { intervals: [5, 10], timeout: 2000 },
            )
            .toBe(true);
        }
        const requests = signIn();
        const shutdown = performance.now();
        schedule.stop();
        const [samples, drained] = await Promise.all([
          requests,
          schedule.drain().then(() => performance.now()),
        ]);
        const timings = [
          reserved - start,
          finished - reserved,
          finished - start,
          drained - shutdown,
        ]
          .map((n) => n.toFixed(1))
          .join("/");
        assert.equal(outcome, blocked ? "55P03" : "completed");
        const rows = await remaining();
        assert.equal(rows, blocked ? 20000 : 0);
        process.stdout.write(
          `Cleanup ${attempt} ${outcome} ms (pool/execute/total/drain): ${timings}, remaining ${rows}, sign-in ms (n=20): ${samples}\n`,
        );
      } finally {
        schedule.stop();
        await schedule.drain();
        await tx.rollback();
      }
    });
  }
  const recovered = await prepareSignIns(6);
  process.stdout.write(
    `Sign-in ms (20 parallel, median/p90/p95), after cleanup: ${await recovered()}\n`,
  );
});
