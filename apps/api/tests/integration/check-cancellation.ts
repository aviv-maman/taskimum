import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { connect, createServer, type Socket } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { connectDatabase, createDatabase, verifyIdentity } from "../../src/db/client.ts";
import { requestBudget, statementFailure } from "../../src/db/request.ts";

// cspell:words nowait
// Only point the loopback fault fixture at the freshly created CI container.
assert.equal(process.env.CI, "true");
assert.equal(process.env.GITHUB_JOB, "integration");
assert.equal(process.env.NODE_ENV, "test");
const env = readEnv(testSettings());
assert.equal(env.connection.host, "127.0.0.1");
assert.equal(env.connection.tls, false);
const database = createDatabase(env);
const { db } = database;
const pool = db.$client;
const single = connectDatabase(env.connection, "taskimum-tests");
const tag = randomUUID();

const event = () => pool`select 1 from security_events where request_id=${tag}`;
const signal = new AbortController().signal;

async function restrictedWrites() {
  for (const table of ["application_settings", "security_events"]) {
    await assert.rejects(
      pool.begin(async (tx) => {
        await tx`truncate ${tx(table)}`;
        assert.fail("Unexpected truncate permission");
      }),
      { code: "42501" },
    );
  }
  await pool`select id from authentication_key_state`;
  await pool.begin(async (tx) => {
    const [user] =
      await tx`insert into users(name,email) values('Fixture',${`${tag}@example.invalid`}) returning id`;
    assert(user);
    const [settings] = await tx`insert into application_settings(owner_user_id,registration_mode)
       values (${user.id},'open') returning id,created_at=updated_at as aligned`;
    assert.equal(settings?.id, 1);
    assert.equal(settings.aligned, true);
    await tx`select id from application_settings where id=1 for share`;
    await tx`update application_settings set registration_mode='disabled',updated_at=clock_timestamp() where id=1`;
    await tx.rollback();
  });

  const [user] =
    await pool`insert into users(name,email) values('Fixture',${`${tag}@example.invalid`}) returning id`;
  assert(user);
  await single.begin(async (holder) => {
    await holder`select id from users where id=${user.id} for update`;
    await assert.rejects(
      pool.begin(async (tx) => {
        await tx`select id from users where id=${user.id} for update`.signal(
          AbortSignal.timeout(100),
        );
      }),
      { code: "57014" },
    );
  });
  await pool.begin(async (tx) => {
    await tx`select id from users where id=${user.id} for update nowait`;
    const [session] = await tx`with sampled as materialized (select clock_timestamp() as at)
      insert into sessions(user_id, token_digest, created_at, updated_at, expires_at)
      select ${user.id},${Buffer.alloc(32)},at,at,at+interval '168 hours' from sampled
      returning created_at >= now() and created_at=updated_at
        and expires_at-created_at=interval '168 hours' as aligned`;
    assert.equal(session?.aligned, true);
  });
  await pool.begin(async (tx) => {
    await tx`update users set auth_version=auth_version+1 where id=${user.id}`;
    await tx`delete from sessions where user_id=${user.id}`;
    await tx.rollback();
  });
  const [original] =
    await pool`select auth_version::text as version from users where id=${user.id}`;
  assert.equal(original?.version, "0");
  assert.equal((await pool`select id from sessions where user_id=${user.id}`).length, 1);
}

async function cancellations() {
  assert.equal(single.options.query_timeout, 37);
  assert.equal(single.options.cancel_timeout, 5);
  const [settings] = await single`select current_setting('statement_timeout') as statement,
    current_setting('lock_timeout') as lock_timeout,current_setting('idle_in_transaction_session_timeout') as idle`;
  assert.deepEqual({ ...settings }, { idle: "1min", lock_timeout: "5s", statement: "30s" });
  const held = await single.reserve();
  try {
    const budget = requestBudget(signal, 39_900);
    assert.equal(await budget.reconcile(single, 1, event()), undefined);
    assert.equal(await requestBudget(signal, 44_999).reconcile(single, 1, event()), undefined);
    await assert.rejects(
      single.begin(() => assert.fail("acquisition cancelled")).signal(AbortSignal.timeout(60)),
      { code: "57014" },
    );
    await assert.rejects(single`select 1`, (e) => statementFailure(e) === "unsent");
  } finally {
    held.release();
  }
  await assert.rejects(
    single`select pg_sleep(10)`.signal(AbortSignal.timeout(100)),
    (e) => statementFailure(e) === "cancelled",
  );
  await single`select 1`;
  const cancel = new AbortController();
  const budget = requestBudget(cancel.signal, 0);
  await assert.rejects(
    db.transaction(async (tx) => {
      budget.check();
      await tx.execute(
        sql`insert into security_events(event_type,outcome,request_id) values('sign_in','failure',${tag})`,
      );
      cancel.abort();
      budget.check();
    }),
    { name: "AbortError" },
  );
  assert.equal((await event()).length, 0);
  await assert.rejects(
    db.transaction(async (tx) => {
      const short = requestBudget(signal, 44_920);
      await tx.execute(sql`select pg_sleep(0.05)`);
      short.check();
      await tx.execute(sql`select pg_sleep(0.05)`);
      short.check();
    }),
    /Request deadline/,
  );

  // Only one connection, so the following query must reuse the cancelled transaction's backend.
  const [before] = await single`select pg_backend_pid() as pid`;
  const limited = drizzle({ client: single });
  const deadline = requestBudget(signal, 43_500);
  let started = false;
  let continued = false;
  await assert.rejects(
    limited.transaction(async (tx) => {
      await deadline.beforeStatement(tx);
      await tx.execute(sql`insert into security_events(event_type,outcome,request_id)
        select 'sign_in','failure',${tag} from pg_sleep(0.25)`);
      await deadline.beforeStatement(tx);
      started = true;
      await tx.execute(sql`select pg_sleep(5)`);
      continued = true;
      deadline.check();
    }),
    (error) => statementFailure(error) === "cancelled",
  );
  assert(deadline.remaining() > 0, "The active query exceeded the cumulative request budget");
  assert(started && !continued);
  assert.equal((await event()).length, 0);
  const [after] =
    await single`select pg_backend_pid() as pid, current_setting('statement_timeout') as timeout`;
  assert.equal(after?.pid, before?.pid);
  assert.equal(after?.timeout, "30s");
  await limited.transaction(async (tx) => {
    await assert.rejects(
      requestBudget(signal, 44_950).beforeStatement(tx),
      /Insufficient request time/,
    );
  });

  await pool.begin(async (tx) => {
    const result =
      await tx`insert into security_events(event_type,outcome,request_id) values('sign_in','failure',${tag}) returning pg_backend_pid() as pid`;
    const pid = Number(result[0]?.pid);
    const check = requestBudget(signal, 0);
    assert.equal(await check.reconcile(pool, pid, event()), false);
    assert.equal(await check.reconcile(pool, pid, event()), undefined);
    const interrupted = requestBudget(AbortSignal.timeout(100), 0);
    assert.equal(
      await interrupted.reconcile(pool, pid, pool`select 1 from pg_sleep(10)`),
      undefined,
    );
  });
  assert.equal((await event()).length, 1);
  await pool`delete from security_events where request_id=${tag}`;
}

async function conflicts() {
  for (const code of ["40001", "40P01"]) {
    const ready = Promise.withResolvers<void>();
    let waiting = 0;
    let attempts = 0;

    const run = (i: number) =>
      pool.begin("isolation level serializable", async (tx) => {
        attempts++;
        if (code === "40001") await tx`select * from security_events where request_id=${tag}`;
        else await tx`select pg_advisory_xact_lock(40,${i})`;
        if (++waiting === 2) ready.resolve();
        await ready.promise;
        if (code === "40001")
          await tx`insert into security_events(event_type,outcome,request_id) values('sign_in','failure',${tag})`;
        else await tx`select pg_advisory_xact_lock(40,${1 - i})`;
      });
    const results = await Promise.allSettled([run(0), run(1)]);
    assert.equal(attempts, 2);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const error = results.find((r) => r.status === "rejected")?.reason;
    assert.equal(error?.code, code);
    assert.equal(statementFailure(error), "aborted");
    await pool`delete from security_events where request_id=${tag}`;
  }
}

// Forward only on loopback. Lose replies while PostgreSQL still processes submitted work.
async function silence(mode: "commit" | "statement" | "pipeline") {
  const requestId = randomUUID();
  const sockets = new Set<Socket>();
  let silent = false;
  const server = createServer((client) => {
    const upstream = connect(env.connection.port, "127.0.0.1");
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        sockets.delete(socket);
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream);
    upstream.on("data", (chunk) => {
      if (!silent) client.write(chunk);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const connection = { ...env.connection, port: address.port };
  const blocked = connectDatabase(connection, "taskimum-tests");
  try {
    await verifyIdentity(blocked, connection);
    let attempts = 0;
    let pid = 0;

    // Warm the prepared statement so no write is waiting for a description.
    const submit = (id: string) =>
      blocked`insert into security_events(event_type,outcome,request_id) values('sign_in','failure',${id})`;
    await submit(randomUUID());
    const start = performance.now();
    const results: PromiseSettledResult<unknown>[] = [];
    if (mode === "pipeline") {
      const [backend] = await blocked`select pg_backend_pid() as pid`;
      pid = Number(backend?.pid);
      silent = true;
      // The second query must still have time left when the first destroys the connection.
      const writes = [submit(requestId), delay(8_000).then(() => submit(requestId))];
      results.push(...(await Promise.allSettled(writes)));
    } else {
      const write = blocked.begin(async (tx) => {
        attempts++;
        const [row] = await tx`select pg_backend_pid() as pid`;
        pid = Number(row?.pid);
        silent = mode === "statement";
        await tx`insert into security_events(event_type,outcome,request_id) values('sign_in','failure',${requestId})`;
        silent = true;
      });
      results.push(...(await Promise.allSettled([write])));
      assert.equal(attempts, 1);
    }
    for (const result of results) {
      assert(result.status === "rejected");
      if (mode === "pipeline") {
        assert.equal(
          result.reason.code,
          result === results[0] ? "QUERY_TIMEOUT" : "CONNECTION_DESTROYED",
        );
        assert.equal(result.reason.cause?.code, "CANCEL_UNANSWERED");
      }
      assert(
        ["QUERY_TIMEOUT", "CONNECTION_DESTROYED", "CONNECTION_CLOSED"].includes(result.reason.code),
        result.reason.code,
      );
      assert.equal(statementFailure(new Error("Wrapped", { cause: result.reason })), "unknown");
    }
    assert(performance.now() - start >= 37_000);
    silent = false;
    const [fresh] = await blocked`select pg_backend_pid() as pid`;
    assert.notEqual(fresh?.pid, pid);
    const observed = await pool`select 1 from security_events where request_id=${requestId}`;
    assert.equal(observed.length, mode === "pipeline" ? 2 : mode === "commit" ? 1 : 0);
  } finally {
    await blocked.end({ timeout: 1 });
    server.close();
    for (const socket of sockets) socket.destroy();
  }
}

try {
  await database.initialize();
  await verifyIdentity(single, env.connection);
  const [fixture] =
    await single`select to_regclass('public.migration_probe') is not null as disposable`;
  assert(fixture?.disposable);
  await restrictedWrites();
  await cancellations();
  await conflicts();
  const start = performance.now();
  const failures = await Promise.allSettled([
    silence("commit"),
    silence("statement"),
    silence("pipeline"),
  ]);
  for (const outcome of failures) if (outcome.status === "rejected") throw outcome.reason;
  process.stdout.write(
    `Silent connection tests took ${Math.round(performance.now() - start)} ms.\n`,
  );
  process.stdout.write(
    "Cumulative deadline, cancellation, conflicts and uncertain commit passed.\n",
  );
} finally {
  await Promise.all([database.close(), single.end()]);
}
