import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { cleanup } from "../../src/db/cleanup.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import {
  AuthUnavailable,
  createOtpService,
  Throttled,
} from "../../src/modules/auth/auth.service.ts";
import { accountKey, digest, identifier } from "../../src/modules/auth/otp.ts";
import { createRegistrationService } from "../../src/modules/auth/registration.service.ts";
import { createSessionService } from "../../src/modules/auth/session.service.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { lostCommit } from "./lost-commit.ts";
import { forceSlugCollision } from "./slug-collision.ts";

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
  assert.equal(await first.issue(email(), "register", "192.0.2.17", budget()), undefined);
  await pool`insert into application_settings(owner_user_id,registration_mode) values(${user.id},'open')`;
});
test("measure sign-in request to committed issuance without delivery latency", async () => {
  const samples: number[] = [];
  for (let i = 0; i < 20; i++) {
    const address = email();
    await pool`insert into users(email,name,email_verified) values(${address},'Synthetic',true)`;
    const start = performance.now();
    const message = await first.issue(address, "sign-in", "192.0.2.214", budget());
    samples.push(performance.now() - start);
    assert(message?.kind === "sign-in");
  }
  samples.sort((a, b) => a - b);
  process.stdout.write(
    `OTP service request to issuance ms (n=20, median/p90/p95): ${[9, 17, 18].map((i) => samples[i]?.toFixed(1)).join("/")}\n`,
  );
});

test.afterAll(async () => {
  await Promise.all([database.close(), other.close()]);
});

test("intent mismatches spend a valid code without charging a wrong guess", async () => {
  const ip = "192.0.2.185";
  const existing = email();
  await pool`insert into users(email,name,email_verified) values(${existing},'User',true)`;
  const unknown = email();
  assert(!(await first.issue(unknown, "sign-in", ip, budget())));
  assert(!(await first.issue(existing, "register", ip, budget())));
  for (const [address, intent, wrong] of [
    [existing, "sign-in", "register"],
    [unknown, "register", "sign-in"],
  ] as const) {
    await assert.rejects(first.issue(address, intent, ip, budget()), Throttled);
    await cooldown(address);
    const message = await first.issue(address, intent, ip, budget());
    assert(message && message.kind === (intent === "register" ? "registration" : "sign-in"));
    assert(!(await first.consume(address, wrong, message.code, budget())));
    const [history] =
      await pool`select cardinality(failure_times) as failures from otp_limits where identifier=${key(address)}`;
    assert.equal(history?.failures, 0);
    assert(!(await second.consume(address, intent, message.code, budget())));
  }
  assert.equal((await pool`select id from users where email=${unknown}`).length, 0);
});

test("a slug collision rolls back registration without replaying the consumed code", async () => {
  const address = email();
  const message = await first.issue(address, "register", "192.0.2.124", budget());
  assert(message);
  const proof = await first.consume(address, "register", message.code, budget());
  assert(proof?.kind === "registration");
  const warnings: string[] = [];
  const service = createRegistrationService(database.db, env.OTP_RATE_LIMIT_SECRET, (value) =>
    warnings.push(value),
  );
  await forceSlugCollision(database.db, () =>
    assert.rejects(service.register(proof, "UTC", budget()), AuthUnavailable),
  );
  assert.deepEqual(warnings, ["Workspace slug collision"]);
  assert.equal((await pool`select 1 from users where email=${address}`).length, 0);
  assert(!(await first.consume(address, "register", message.code, budget())));
});

test("a lost registration acknowledgement observes both original IDs once and withholds access", async () => {
  const address = email();
  const message = await first.issue(address, "register", "192.0.2.125", budget());
  assert(message);
  const proof = await first.consume(address, "register", message.code, budget());
  assert(proof?.kind === "registration");
  const fault = await lostCommit(env);
  const check = budget();
  const reconcile = check.reconcile;
  const observations: (boolean | undefined)[] = [];
  check.reconcile = async (...args) => {
    const result = await reconcile(...args);
    observations.push(result);
    return result;
  };
  try {
    const service = createRegistrationService(fault.db, env.OTP_RATE_LIMIT_SECRET, assert.fail);
    await assert.rejects(service.register(proof, "UTC", check), { uncertain: true });
  } finally {
    await fault.close();
  }
  assert.deepEqual(observations, [true]);
  const accounts = await pool`select s.id from users u join workspaces w on w.owner_user_id=u.id
    left join sessions s on s.user_id=u.id where u.email=${address}`;
  assert(accounts.length === 1 && accounts[0]?.id === null);
  await cooldown(address);
  const fresh = await first.issue(address, "sign-in", "192.0.2.125", budget());
  assert(fresh);
  const identity = await first.consume(address, "sign-in", fresh.code, budget());
  assert(identity?.kind === "sign-in");
  assert(await createSessionService(database.db).signIn(identity, {}, budget()));
});

test("registration serializes claims and hands the inserted version to sign-in", async () => {
  const registration = createRegistrationService(
    database.db,
    env.OTP_RATE_LIMIT_SECRET,
    assert.fail,
  );
  const signIn = createSessionService(database.db);
  for (const [zone, expected] of [
    ["Asia/Jerusalem", "Asia/Jerusalem"],
    ["+02:00", "UTC"],
    ["invalid", "UTC"],
    [undefined, "UTC"],
  ] as const) {
    const address = email();
    const message = await first.issue(address, "register", "192.0.2.186", budget());
    assert(message);
    const proof = await first.consume(address, "register", message.code, budget());
    assert(proof?.kind === "registration");
    const claims = await Promise.all([
      registration.register(proof, zone, budget()),
      registration.register(proof, zone, budget()),
    ]);
    assert.equal(claims.filter(Boolean).length, 1);
    const identity = claims.find(Boolean);
    assert(identity && identity.authVersion === 0n);
    const [row] =
      await pool`select w.time_zone, w.slug, u.name, u.email_verified, u.last_login_at, u.onboarding_completed_at
      from workspaces w join users u on w.owner_user_id=u.id where u.id=${identity.userId}`;
    assert(
      row?.email_verified &&
        row.name === "User" &&
        row.last_login_at === null &&
        row.onboarding_completed_at === null,
    );
    assert.equal(row.time_zone, expected);
    assert(/^ws-[0-9a-f]{24}$/.test(row.slug));
    const [marker] =
      await pool`select registration_verification_id as marker,cardinality(request_times) as requests
      from otp_limits where identifier=${key(address)}`;
    assert(marker?.marker === null && marker.requests === 1);
    await pool`update users set auth_version=auth_version+1 where id=${identity.userId}`;
    assert(!(await signIn.signIn(identity, {}, budget())));
  }
});

for (const lock of ["accounting", "settings"]) {
  test(`registration expires while waiting for the ${lock} lock`, async () => {
    const address = email();
    const message = await first.issue(address, "register", "192.0.2.199", budget());
    assert(message);
    const proof = await first.consume(address, "register", message.code, budget());
    assert(proof?.kind === "registration");
    const service = createRegistrationService(other.db, env.OTP_RATE_LIMIT_SECRET, assert.fail);
    await pool`update otp_limits set registration_expires_at=clock_timestamp()+interval '1 second'
      where identifier=${key(address)}`;
    let pending: ReturnType<typeof service.register> | undefined;
    await pool.begin(async (tx) => {
      if (lock === "accounting")
        await tx`select id from otp_limits where identifier=${key(address)} for update`;
      else await tx`select id from application_settings where id=1 for update`;
      pending = service.register(proof, "UTC", budget());
      await test.expect
        .poll(
          async () => {
            const [blocked] = await tx`select 1 from pg_stat_activity
          where pg_backend_pid()=any(pg_blocking_pids(pid))`;
            return !!blocked;
          },
          { intervals: [10, 25], timeout: 900 },
        )
        .toBe(true);
      await tx`select pg_sleep_until(registration_expires_at) from otp_limits where identifier=${key(address)}`;
    });
    assert(pending);
    assert.equal(await pending, undefined);
    assert.equal((await pool`select 1 from users where email=${address}`).length, 0);
  });
}

test("cleanup keeps an active handoff and removes abandoned proof independently of live counters", async () => {
  const registration = createRegistrationService(other.db, env.OTP_RATE_LIMIT_SECRET, assert.fail);
  for (const abandoned of [false, true]) {
    const address = email();
    const message = await first.issue(address, "register", "192.0.2.200", budget());
    assert(message);
    const proof = await first.consume(address, "register", message.code, budget());
    assert(proof?.kind === "registration");
    if (abandoned) {
      await pool`update otp_limits set registration_expires_at=clock_timestamp() where identifier=${key(address)}`;
      await cleanup(pool, 30);
      const [live] = await pool`select 1 from otp_limits where identifier=${key(address)}
        and registration_verification_id is null and registration_expires_at is null and cardinality(request_times)=1`;
      assert(live);
    }
    await pool`update otp_limits set request_times=array[now()-interval '15 minutes'] where identifier=${key(address)}`;
    assert.equal(await cleanup(pool, 30), "completed");
    if (abandoned) {
      assert.equal(
        (await pool`select 1 from otp_limits where identifier=${key(address)}`).length,
        0,
      );
      assert.equal(await registration.register(proof, "UTC", budget()), undefined);
    } else assert(await registration.register(proof, "UTC", budget()));
  }
});

test("cleanup skips a competing instance and rolls back earlier deletions on a lock timeout", async () => {
  const address = email();
  await pool`insert into otp_limits(scope, identifier) values('email',${key(address)})`;
  const [event] = await pool`insert into security_events(event_type,outcome,created_at)
    values ('sign_in','failure',now()-interval '30 days') returning id`;
  assert(event);
  await pool.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(1,2)`;
    assert.equal(await cleanup(other.db.$client, 30), "skipped");
  });
  await pool.begin(async (tx) => {
    await tx`delete from security_events where id=${event.id}`;
    await assert.rejects(cleanup(other.db.$client, 30), { code: "55P03" });
    assert((await tx`select 1 from otp_limits where identifier=${key(address)}`).length);
    await tx.rollback();
  });
  assert.equal(await cleanup(other.db.$client, 30), "completed");
  assert.equal((await pool`select 1 from security_events where id=${event.id}`).length, 0);
  assert.equal((await pool`select 1 from otp_limits where identifier=${key(address)}`).length, 0);
});

test("locked registration rejects a disabled mode or a superseding resend", async () => {
  const registration = createRegistrationService(
    database.db,
    env.OTP_RATE_LIMIT_SECRET,
    assert.fail,
  );
  const address = email();
  const ip = "192.0.2.187";
  const message = await first.issue(address, "register", ip, budget());
  assert(message);
  const proof = await first.consume(address, "register", message.code, budget());
  assert(proof?.kind === "registration");
  await mode("disabled");
  try {
    assert(!(await registration.register(proof, "UTC", budget())));
  } finally {
    await mode("open");
  }
  await cooldown(address);
  assert(await second.issue(address, "register", ip, budget()));
  assert(!(await registration.register(proof, "UTC", budget())));
  assert.equal((await pool`select 1 from users where email=${address}`).length, 0);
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
  assert.equal(await first.consume(address, "sign-in", code, b), null);
  assert(tested);
  const [row] = await pool`select failed_attempts from verifications where id=${proof.id}`;
  assert.equal(row?.failed_attempts, 0);
  const [history] =
    await pool`select cardinality(failure_times) as failures from otp_limits where identifier=${key(address)}`;
  assert.equal(history?.failures, 1);
});

test("lock timeout preserves the previous verification and allows unrelated addresses", async () => {
  const address = email();
  const message = await first.issue(address, "register", "192.0.2.113", budget());
  assert(message);
  await cooldown(address);
  await pool.begin(async (tx) => {
    await tx`select id from otp_limits where identifier=${key(address)} for update`;
    const waiting = assert.rejects(
      second.issue(address, "register", "192.0.2.112", budget()),
      AuthUnavailable,
    );
    assert(await first.issue(email(), "register", "192.0.2.113", budget()));
    await waiting;
  });
  assert(await second.consume(address, "register", message.code, budget()));
});

test("rejected registration consumes the code permanently, even after reopening", async () => {
  const address = email();
  const message = await first.issue(address, "register", "192.0.2.114", budget());
  assert(message);
  await mode("disabled");
  try {
    assert.equal(await first.consume(address, "register", message.code, budget()), null);
  } finally {
    await mode("open");
  }
  assert.equal(await second.consume(address, "register", message.code, budget()), null);
});

test("lost commit acknowledgements withhold delivery and proof without replay", async () => {
  const ip = "192.0.2.115";
  const fault = await lostCommit(env);
  const service = createOtpService(fault.db, env);
  const address = email();
  try {
    const uncertain = (e: unknown) => e instanceof AuthUnavailable && e.uncertain;
    await assert.rejects(service.issue(address, "register", ip, budget()), uncertain);
    await assert.rejects(first.issue(address, "register", ip, budget()), Throttled);
    const [state] =
      await pool`select cardinality(request_times) as requests from otp_limits where identifier=${key(address)}`;
    assert.equal(state?.requests, 1);
    await cooldown(address);
    const message = await first.issue(address, "register", ip, budget());
    assert(message);
    await assert.rejects(service.consume(address, "register", message.code, budget()), uncertain);
    assert.equal(await first.consume(address, "register", message.code, budget()), null);
  } finally {
    await fault.close();
  }
});

test("concurrent issuance, exact snapshots and single consumption across pools", async () => {
  const ip = "192.0.2.116";
  const outcomes = await Promise.allSettled([
    first.issue(owner, "sign-in", ip, budget()),
    second.issue(owner, "sign-in", ip, budget()),
  ]);
  const success = outcomes.find((r) => r.status === "fulfilled")?.value;
  assert(success);
  const blocked = outcomes.find((r) => r.status === "rejected")?.reason;
  assert(blocked instanceof Throttled && blocked.seconds === 60);
  await pool`update users set auth_version=auth_version+1 where email=${owner}`;
  const results = await Promise.all([
    first.consume(owner, "sign-in", success.code, budget()),
    second.consume(owner, "sign-in", success.code, budget()),
  ]);
  const consumed = results.find(Boolean);
  assert(consumed?.kind === "sign-in" && consumed.authVersion === 9007199254740993n);
  assert.equal(results.filter(Boolean).length, 1);
});
test("registration marker survives consumption but a suppressed resend removes all proof", async () => {
  const ip = "192.0.2.117";
  const address = email();
  const issued = await first.issue(address, "register", ip, budget());
  assert(issued);
  const [pair] = await pool`select 1 from otp_limits l join verifications v
    on v.id=l.registration_verification_id where l.identifier=${key(address)}
    and l.registration_expires_at=v.expires_at`;
  assert(pair);
  const consumed = await second.consume(address, "register", issued.code, budget());
  assert(consumed?.kind === "registration");
  const [marker] =
    await pool`select registration_verification_id as id from otp_limits where identifier=${key(address)}
    and registration_expires_at between clock_timestamp()+interval '40 seconds' and clock_timestamp()+interval '45 seconds'`;
  assert(marker?.id === consumed.verificationId);
  await cooldown(address);
  const resend = await first.issue(address, "register", ip, budget());
  assert(resend);
  await mode("disabled");
  try {
    await assert.rejects(first.issue(address, "register", ip, budget()), Throttled);
    await cooldown(address);
    assert.equal(await second.issue(address, "register", ip, budget()), undefined);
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
  assert.equal(await first.consume(address, "register", resend.code, budget()), null);
});
test("three errors exhaust one code, ten span resends, expiration charges only the address", async () => {
  const ip = "192.0.2.118";
  const address = email();
  for (let i = 0; i < 3; i++) {
    const message = await first.issue(address, "register", ip, budget());
    assert(message);
    const wrong = message.code === "000000" ? "000001" : "000000";
    const [before] =
      await pool`select expires_at::text as deadline from verifications where identifier=${identifier(address)}`;
    for (let n = 0; n < 3; n++)
      assert.equal(await second.consume(address, "register", wrong, budget()), null);
    const [after] =
      await pool`select failed_attempts,expires_at::text as deadline from verifications where identifier=${identifier(address)}`;
    assert(after?.failed_attempts === 3 && after.deadline === before?.deadline);
    if (i === 0)
      assert.equal(await first.consume(address, "register", message.code, budget()), null);
    await cooldown(address);
  }
  await assert.rejects(first.consume(address, "register", "999999", budget()), Throttled);
  const expired = email();
  await pool`insert into verifications(identifier,kind,code_digest,created_at,updated_at,expires_at)
 values(${identifier(expired)},'registration',${Buffer.alloc(32)},now()-interval '300 seconds',now(),now())`;
  assert.equal(await first.consume(expired, "register", "000000", budget()), null);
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
    first.issue(email(), "register", shared, budget()),
    second.issue(email(), "register", shared, budget()),
  ]);
  assert.equal(outcomes.filter((r) => r.status === "fulfilled").length, 1);
  const address = email();
  await pool`insert into otp_limits(scope,identifier,request_times) values('email',${key(address)},array[now(),now()-interval '120 seconds',now(),now(),now()])`;
  await assert.rejects(
    first.issue(address, "register", shared, budget()),
    (e) => e instanceof Throttled && e.seconds === 900,
  );
  await assert.rejects(
    first.issue(address, "register", ip, budget()),
    (e) => e instanceof Throttled && e.seconds === 780,
  );
  await pool`update otp_limits set request_times=array_fill(now()-interval '15 minutes',array[5]) where identifier=${key(address)}`;
  assert(await first.issue(address, "register", ip, budget()));
});
test("cancelled operations cannot charge or consume", async () => {
  const ip = "192.0.2.120";
  const address = email();
  const message = await first.issue(address, "register", ip, budget());
  assert(message);
  await assert.rejects(
    second.consume(address, "register", message.code, requestBudget(AbortSignal.abort(), 0)),
    AuthUnavailable,
  );
  assert(await first.consume(address, "register", message.code, budget()));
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
  const issued = await first.issue(owner, "sign-in", ip, isolated());
  assert(issued);
  assert((await first.consume(owner, "sign-in", issued.code, isolated()))?.kind === "sign-in");
  assert.equal(await first.issue(email(), "register", ip, isolated()), undefined);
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
  await assert.rejects(first.issue(address, "register", ip, b), AuthUnavailable);
  assert.equal((await pool`select 1 from otp_limits where identifier=${key(address)}`).length, 0);
});

test("a failed accounting write rolls replacement and attempt changes back", async () => {
  const ip = "192.0.2.123";
  const address = email();
  const previous = await first.issue(address, "register", ip, budget());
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
  await assert.rejects(second.issue(address, "register", ip, failAfterMutation()), AuthUnavailable);
  await assert.rejects(
    first.consume(
      address,
      "register",
      previous.code === "000000" ? "000001" : "000000",
      failAfterMutation(),
    ),
    AuthUnavailable,
  );
  const [row] =
    await pool`select cardinality(failure_times) as failures,cardinality(request_times) as requests from otp_limits where identifier=${key(address)}`;
  assert(row?.failures === 0 && row.requests === 1);
  assert(await first.consume(address, "register", previous.code, budget()));
});

test("a correct submission racing the third error has only one terminal result", async () => {
  const ip = "192.0.2.124";
  const address = email();
  const issued = await first.issue(address, "register", ip, budget());
  assert(issued);
  const wrong = issued.code === "000000" ? "000001" : "000000";
  for (let n = 0; n < 2; n++)
    assert.equal(await first.consume(address, "register", wrong, budget()), null);
  const [accepted, rejected] = await Promise.all([
    first.consume(address, "register", issued.code, budget()),
    second.consume(address, "register", wrong, budget()),
  ]);
  assert(!rejected);
  const [record] =
    await pool`select failed_attempts from verifications where identifier=${identifier(address)}`;
  assert(accepted ? !record : record?.failed_attempts === 3);
  assert.equal(await first.consume(address, "register", issued.code, budget()), null);
});
