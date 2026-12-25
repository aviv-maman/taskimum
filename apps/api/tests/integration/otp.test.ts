import assert from "node:assert/strict";
import { execFile } from "node:child_process";
// cspell:words savepoint
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { connect, createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import {
  AuthUnavailable,
  createOtpService,
  Throttled,
} from "../../src/modules/auth/auth.service.ts";
import { accountKey, digest, identifier } from "../../src/modules/auth/otp.ts";
import { hasDisposableDatabase } from "./disposable.ts";

const env = readEnv(testSettings());
const database = createDatabase(env);
const other = createDatabase(env);
const pool = database.db.$client;
const first = createOtpService(database.db, env);
const second = createOtpService(other.db, env);
const budget = () => requestBudget(new AbortController().signal, 0);
const email = () => `${randomUUID()}@example.invalid`;
const key = (value: string) => accountKey(env.OTP_RATE_LIMIT_SECRET, "email", value);
const owner = email();
const cooldown = async (address: string) => {
  await pool`update otp_limits set request_times=
 array(select x-interval '61 seconds' from unnest(request_times) x)
 where identifier=${key(address)}`;
};
const mode = async (value: "open" | "disabled") => {
  await pool`update application_settings set registration_mode=${value} where id=1`;
};

test.beforeAll(async () => {
  await Promise.all([database.initialize(), other.initialize()]);
  test.skip(!(await hasDisposableDatabase(pool)), "Requires the isolated integration cluster");
  const [user] =
    await pool`insert into users(email,name,auth_version) values(${owner},'Synthetic',9007199254740993) returning id`;
  assert(user);
  assert.equal(await first.issue(email(), "192.0.2.17", budget()), undefined);
  await pool`insert into application_settings(owner_user_id,registration_mode) values(${user.id},'open')`;
});
test.afterAll(async () => {
  await Promise.all([database.close(), other.close()]);
});

test("independent API processes share a cooldown after restart", async () => {
  const address = email();
  const run = async () =>
    (
      await promisify(execFile)(
        process.execPath,
        [fileURLToPath(new URL("./otp-process.ts", import.meta.url)), address],
        { windowsHide: true },
      )
    ).stdout;
  assert.deepEqual((await Promise.all([run(), run()])).sort(), ["admitted", "blocked"]);
  assert.equal(await run(), "blocked");
});

test("database expiry between comparison and deletion overrides a valid code", async () => {
  const address = email();
  const [user] = await pool`select id from users where email=${owner}`;
  assert(user);
  const [generated] = await pool`select uuidv7() as id`;
  assert(generated);
  const proof = {
    authVersion: 0n,
    id: generated.id,
    identifier: identifier(address),
    kind: "sign-in" as const,
    userId: user.id,
  };
  const code = "012345";
  const mac = digest(env.OTP_HMAC_SECRET, proof, code);
  await pool`insert into verifications(id,identifier,kind,user_id,auth_version,code_digest,created_at,updated_at,expires_at)
 values(${proof.id},${proof.identifier},'sign-in',${proof.userId},0,${mac},now(),now(),now()+interval '1 second')`;
  const b = budget();
  const normal = b.beforeStatement;
  let afterLookup = false;
  let outer: Parameters<typeof normal>[0] | undefined;
  let tested = false;
  b.beforeStatement = async (tx) => {
    await normal(tx);
    outer ??= tx;
    if (tx !== outer) afterLookup = true;
    else if (afterLookup && !tested) {
      tested = true;
      const [row] = await tx.execute(
        sql`select clock_timestamp()<expires_at as live from verifications where id=${proof.id}`,
      );
      assert(row?.live);
      await tx.execute(sql`select pg_sleep(1)`);
    }
  };
  assert.equal(await first.consume(address, code, b), null);
  assert(tested);
  const [row] = await pool`select failed_attempts from verifications where id=${proof.id}`;
  assert.equal(row?.failed_attempts, 0);
  const [history] =
    await pool`select cardinality(failure_times) as failures from otp_limits where identifier=${key(address)}`;
  assert.equal(history?.failures, 1);
});

test("lock timeout preserves the previous verification and allows unrelated addresses", async () => {
  const address = email();
  const message = await first.issue(address, "192.0.2.113", budget());
  assert(message);
  await cooldown(address);
  await pool.begin(async (tx) => {
    await tx`select id from otp_limits where identifier=${key(address)} for update`;
    const waiting = assert.rejects(second.issue(address, "192.0.2.112", budget()), AuthUnavailable);
    assert(await first.issue(email(), "192.0.2.113", budget()));
    await waiting;
  });
  assert(await second.consume(address, message.code, budget()));
});

test("rejected registration consumes the code permanently, even after reopening", async () => {
  const address = email();
  const message = await first.issue(address, "192.0.2.114", budget());
  assert(message);
  await mode("disabled");
  try {
    assert.equal(await first.consume(address, message.code, budget()), null);
  } finally {
    await mode("open");
  }
  assert.equal(await second.consume(address, message.code, budget()), null);
});

test("lost commit acknowledgements withhold delivery and proof without replay", async () => {
  const ip = "192.0.2.115";
  assert(env.connection.host === "127.0.0.1" && !env.connection.tls);
  const server = createServer((client) => {
    const upstream = connect(env.connection.port, "127.0.0.1");
    for (const socket of [client, upstream]) {
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream);
    // PostgreSQL CommandComplete for COMMIT. Drop the acknowledgement, not the work.
    upstream.on("data", (chunk) => {
      if (chunk.includes("COMMIT\0")) client.destroy();
      else client.write(chunk);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const bound = server.address();
  assert(bound && typeof bound !== "string");
  const fault = createDatabase({ ...env, connection: { ...env.connection, port: bound.port } });
  const service = createOtpService(fault.db, env);
  const address = email();
  try {
    const uncertain = (e: unknown) => e instanceof AuthUnavailable && e.uncertain;
    await assert.rejects(service.issue(address, ip, budget()), uncertain);
    await assert.rejects(first.issue(address, ip, budget()), Throttled);
    const [state] =
      await pool`select cardinality(request_times) as requests from otp_limits where identifier=${key(address)}`;
    assert.equal(state?.requests, 1);
    await cooldown(address);
    const message = await first.issue(address, ip, budget());
    assert(message);
    await assert.rejects(service.consume(address, message.code, budget()), uncertain);
    assert.equal(await first.consume(address, message.code, budget()), null);
  } finally {
    await fault.close();
    server.close();
  }
});

test("concurrent issuance, exact snapshots and single consumption across pools", async () => {
  const ip = "192.0.2.116";
  const outcomes = await Promise.allSettled([
    first.issue(owner, ip, budget()),
    second.issue(owner, ip, budget()),
  ]);
  const success = outcomes.find((r) => r.status === "fulfilled")?.value;
  assert(success);
  const blocked = outcomes.find((r) => r.status === "rejected")?.reason;
  assert(blocked instanceof Throttled && blocked.seconds === 60);
  await pool`update users set auth_version=auth_version+1 where email=${owner}`;
  const results = await Promise.all([
    first.consume(owner, success.code, budget()),
    second.consume(owner, success.code, budget()),
  ]);
  const consumed = results.find(Boolean);
  assert(consumed?.kind === "sign-in" && consumed.authVersion === 9007199254740993n);
  assert.equal(results.filter(Boolean).length, 1);
});
test("registration marker survives consumption but a suppressed resend removes all proof", async () => {
  const ip = "192.0.2.117";
  const address = email();
  const issued = await first.issue(address, ip, budget());
  assert(issued);
  const consumed = await second.consume(address, issued.code, budget());
  assert(consumed?.kind === "registration");
  const [marker] =
    await pool`select registration_verification_id as id from otp_limits where identifier=${key(address)}`;
  assert(marker?.id === consumed.verificationId);
  await cooldown(address);
  const resend = await first.issue(address, ip, budget());
  assert(resend);
  await mode("disabled");
  try {
    await assert.rejects(first.issue(address, ip, budget()), Throttled);
    await cooldown(address);
    assert.equal(await second.issue(address, ip, budget()), undefined);
    assert.equal(
      (await pool`select 1 from verifications where identifier=${identifier(address)}`).length,
      0,
    );
    const [state] =
      await pool`select registration_verification_id is null as cleared,cardinality(request_times) as charges from otp_limits where identifier=${key(address)}`;
    assert(state?.cleared && state.charges === 3);
  } finally {
    await mode("open");
  }
  assert.equal(await first.consume(address, resend.code, budget()), null);
});
test("three errors exhaust one code, ten span resends, expiration charges only the address", async () => {
  const ip = "192.0.2.118";
  const address = email();
  for (let i = 0; i < 3; i++) {
    const message = await first.issue(address, ip, budget());
    assert(message);
    const wrong = message.code === "000000" ? "000001" : "000000";
    const [before] =
      await pool`select expires_at::text as deadline from verifications where identifier=${identifier(address)}`;
    for (let n = 0; n < 3; n++) assert.equal(await second.consume(address, wrong, budget()), null);
    const [after] =
      await pool`select failed_attempts,expires_at::text as deadline from verifications where identifier=${identifier(address)}`;
    assert(after?.failed_attempts === 3 && after.deadline === before?.deadline);
    if (i === 0) assert.equal(await first.consume(address, message.code, budget()), null);
    await cooldown(address);
  }
  await assert.rejects(first.consume(address, "999999", budget()), Throttled);
  const expired = email();
  await pool`insert into verifications(identifier,kind,code_digest,created_at,updated_at,expires_at)
 values(${identifier(expired)},'registration',${Buffer.alloc(32)},now()-interval '300 seconds',now(),now())`;
  assert.equal(await first.consume(expired, "000000", budget()), null);
  const [record] =
    await pool`select failed_attempts from verifications where identifier=${identifier(expired)}`;
  assert.equal(record?.failed_attempts, 0);
});
test("shared IP and email windows preserve duplicates and round the longest wait up", async () => {
  const ip = "192.0.2.119";
  const shared = "2001:db8::1";
  const sharedKey = accountKey(env.OTP_RATE_LIMIT_SECRET, "ip", shared);
  await pool`insert into otp_limits(scope,identifier,request_times) values('ip',${sharedKey},array_fill(now(),array[19]))`;
  const outcomes = await Promise.allSettled([
    first.issue(email(), shared, budget()),
    second.issue(email(), shared, budget()),
  ]);
  assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
  const address = email();
  await pool`insert into otp_limits(scope,identifier,request_times) values('email',${key(address)},array[now(),now()-interval '120 seconds',now(),now(),now()])`;
  await assert.rejects(
    first.issue(address, shared, budget()),
    (e) => e instanceof Throttled && e.seconds === 900,
  );
  await assert.rejects(
    first.issue(address, ip, budget()),
    (e) => e instanceof Throttled && e.seconds === 780,
  );
  await pool`update otp_limits set request_times=array_fill(now()-interval '15 minutes',array[5]) where identifier=${key(address)}`;
  assert(await first.issue(address, ip, budget()));
});
test("cancelled operations cannot charge or consume", async () => {
  const ip = "192.0.2.120";
  const address = email();
  const message = await first.issue(address, ip, budget());
  assert(message);
  await assert.rejects(
    second.consume(address, message.code, requestBudget(AbortSignal.abort(), 0)),
    AuthUnavailable,
  );
  assert(await first.consume(address, message.code, budget()));
});

test("isolated settings failures suppress registration, never discard reliable sign-in", async () => {
  const ip = "192.0.2.121";
  // Hide only the settings table inside the lookup savepoint. Its rollback restores search_path.
  const isolated = () => {
    const b = budget();
    const normal = b.beforeStatement;
    let outer: Parameters<typeof normal>[0] | undefined;
    b.beforeStatement = async (tx) => {
      await normal(tx);
      outer ??= tx;
      if (tx !== outer) await tx.execute(sql`set local search_path to pg_catalog`);
    };
    return b;
  };
  await cooldown(owner);
  const issued = await first.issue(owner, ip, isolated());
  assert(issued);
  assert((await first.consume(owner, issued.code, isolated()))?.kind === "sign-in");
  assert.equal(await first.issue(email(), ip, isolated()), undefined);
});

test("loss of the connection in a settings lookup never continues or charges", async () => {
  const ip = "192.0.2.122";
  const address = email();
  const b = budget();
  const normal = b.beforeStatement;
  let outer: Parameters<typeof normal>[0] | undefined;
  b.beforeStatement = async (tx) => {
    await normal(tx);
    outer ??= tx;
    if (tx !== outer) await tx.execute(sql`select pg_terminate_backend(pg_backend_pid())`);
  };
  await assert.rejects(first.issue(address, ip, b), AuthUnavailable);
  assert.equal((await pool`select 1 from otp_limits where identifier=${key(address)}`).length, 0);
});

test("a failed accounting write rolls replacement and attempt changes back", async () => {
  const ip = "192.0.2.123";
  const address = email();
  const previous = await first.issue(address, ip, budget());
  assert(previous);
  await cooldown(address);
  const failAfterMutation = () => {
    const b = budget();
    const normal = b.beforeStatement;
    b.beforeStatement = async (tx) => {
      await normal(tx);
      const [row] = await tx.execute(sql`select exists(select 1 from verifications
 where identifier=${identifier(address)} and (failed_attempts>0 or created_at>=transaction_timestamp())) as changed`);
      if (row?.changed) await tx.execute(sql`select 1/0`);
    };
    return b;
  };
  await assert.rejects(second.issue(address, ip, failAfterMutation()), AuthUnavailable);
  await assert.rejects(
    first.consume(address, previous.code === "000000" ? "000001" : "000000", failAfterMutation()),
    AuthUnavailable,
  );
  const [row] =
    await pool`select cardinality(failure_times) as failures,cardinality(request_times) as requests from otp_limits where identifier=${key(address)}`;
  assert(row?.failures === 0 && row.requests === 1);
  assert(await first.consume(address, previous.code, budget()));
});

test("a correct submission racing the third error has only one terminal result", async () => {
  const ip = "192.0.2.124";
  const address = email();
  const issued = await first.issue(address, ip, budget());
  assert(issued);
  const wrong = issued.code === "000000" ? "000001" : "000000";
  for (let n = 0; n < 2; n++) assert.equal(await first.consume(address, wrong, budget()), null);
  const [accepted, rejected] = await Promise.all([
    first.consume(address, issued.code, budget()),
    second.consume(address, wrong, budget()),
  ]);
  assert(!rejected);
  const [record] =
    await pool`select failed_attempts from verifications where identifier=${identifier(address)}`;
  assert(accepted ? !record : record?.failed_attempts === 3);
  assert.equal(await first.consume(address, issued.code, budget()), null);
});
