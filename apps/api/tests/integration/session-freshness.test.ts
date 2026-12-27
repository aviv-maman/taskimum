import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";
import { test } from "@playwright/test";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { buildApp, buildInfo } from "../../src/app.ts";
import { administrationRoutes } from "../../src/modules/auth/administration.routes.ts";
import { createDelivery } from "../../src/modules/auth/delivery.ts";
import { identityRoutes } from "../../src/modules/auth/identity.routes.ts";
import { createIdentityService } from "../../src/modules/auth/identity.service.ts";
import { accountKey, identifier } from "../../src/modules/auth/otp.ts";
import { recoveryRoutes } from "../../src/modules/auth/recovery.routes.ts";
import { authEvents } from "../../src/modules/auth/security-events.ts";
import { sessionTiming } from "../../src/modules/auth/session.repository.ts";
import { sessionRoutes } from "../../src/modules/auth/session.routes.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, database, env, grant, pool, prepareRecovery, service, sessions } =
  recoveryFixture();
const app = buildApp(env);
const identity = createIdentityService(database.db, env);
let eventFailures = 0;
const events = authEvents(database.db, () => {
  eventFailures++;
});
let deliveries = 0;
const delivery = createDelivery(
  async () => {
    deliveries++;
    return "accepted";
  },
  () => {},
);
const shared = { delivery, env, events, fromNext: () => false, sessions };
app.register(administrationRoutes, { ...shared, build: buildInfo(env), db: database.db });
app.register(recoveryRoutes, { ...shared, service });
app.register(identityRoutes, { ...shared, service: identity });
app.register(sessionRoutes, { ...shared, service: sessions });
// Like the recovery suite, run after otp.test.ts checks the uninitialized installation.
test.beforeAll(async () => {
  await prepareRecovery();
  await app.ready();
});
test.afterEach(() => assert.equal(eventFailures, 0));
test.afterAll(async () => {
  await delivery.close();
  await app.close();
  await database.close();
});

type Actor = Awaited<ReturnType<typeof grant>>;
const codes = "/api/v1/recovery-codes";
const emailChange = "/api/v1/users/me/email-change";

async function submit(
  actor: Actor,
  url: string,
  payload: object,
  method: "POST" | "PATCH" = "POST",
) {
  return app.inject({ headers: actor.headers, method, payload, url });
}

type Response = Awaited<ReturnType<typeof submit>>;

function requirePrompt(response: Response) {
  assert.equal(response.statusCode, 403);
  assert.equal(response.json().code, "REAUTHENTICATION_REQUIRED");
  assert(!response.headers["set-cookie"]);
}

// Observe the waiter before crossing the deadline. A request that started stale proves nothing.
async function blocked(
  actor: Actor,
  lock: "settings" | "session" | "codes" | Buffer,
  start: () => Promise<Response>,
  outcome: "expire" | "revoke" = "expire",
  beforeRevoke?: () => Promise<void>,
) {
  const { sessionId, userId } = actor.context;
  const sent = deliveries;
  let pending: Promise<Response> | undefined;
  await pool
    .begin(async (tx) => {
      if (lock === "settings") await tx`select id from application_settings where id=1 for update`;
      else if (lock === "session")
        await tx`select id from sessions where id=${sessionId} for update`;
      else if (lock === "codes")
        await tx`select id from recovery_codes where user_id=${userId} for update`;
      else
        await tx`select id from otp_limits where scope='email' and identifier=${lock} for update`;
      pending = start();
      await test.expect
        .poll(
          async () => {
            const [row] = await tx`select exists(select from pg_locks where not granted
        and pg_backend_pid()=any(pg_blocking_pids(pid))) as waiting`;
            return row?.waiting;
          },
          { intervals: [5, 10], timeout: 4000 },
        )
        .toBe(true);
      const [sample] =
        await tx`select extract(epoch from created_at + interval '900 seconds' - clock_timestamp()) as remaining
      from sessions where id=${sessionId}`;
      assert(
        sample && Number(sample.remaining) > 0,
        "Session must still be fresh at the lock wait",
      );
      if (outcome === "revoke") {
        await beforeRevoke?.();
        await tx`delete from sessions where id=${sessionId}`;
      } else {
        await tx`select pg_sleep(${sample.remaining}::double precision)`;
        const [after] =
          await tx`select clock_timestamp() >= created_at + interval '900 seconds' as stale
        from sessions where id=${sessionId}`;
        assert(after?.stale);
      }
    })
    .catch(async (error: unknown) => {
      // Rollback releases the lock before we drain a request whose wait assertion failed.
      await pending;
      throw error;
    });
  assert(pending);
  const response = await pending;
  if (outcome === "expire") requirePrompt(response);
  else assert.equal(response.statusCode, 401);
  await setImmediate();
  assert.equal(deliveries, sent);
}

// Compare row versions without collecting credentials, email addresses or recovery codes.
async function protectedRows(userId: string) {
  return pool`select id,xmin::text as revision from users where id=${userId}
    union all select id,xmin::text from sessions where user_id=${userId}
    union all select id,xmin::text from recovery_codes where user_id=${userId}
    union all select id,xmin::text from security_events where user_id=${userId} and outcome='success'
    order by id`;
}

test("the session timing query admits the last microsecond and rejects exact equality", async () => {
  const { context } = await grant();
  const { sessionId, userId } = context;
  const [times] = await pool`select (created_at + interval '899.999999 seconds')::text as last,
    (created_at + interval '900 seconds')::text as deadline from sessions where id=${sessionId}`;
  assert(times);
  // Pin only the clock in the real timing query. HTTP lock tests use the live database clock.
  for (const [instant, fresh] of [
    [times.last, true],
    [times.deadline, false],
  ] as const) {
    await database.db.transaction(async (tx) => {
      mock.method(
        tx,
        "execute",
        (query: SQL) => {
          const { sql, params } = new PgDialect().sqlToQuery(query);
          assert(params.every((value) => typeof value === "string"));
          assert.equal(sql.match(/clock_timestamp\(\)/g)?.length, 1);
          return pool.unsafe(
            sql.replace("clock_timestamp()", `$${params.length + 1}::timestamptz`),
            [...params, instant],
          );
        },
        { times: 1 },
      );
      const [row] = await sessionTiming(tx, userId, [sessionId], budget());
      assert(row && row.stamp === instant);
      assert.equal(row.fresh, fresh);
    });
  }
});

test("a fresh session can issue codes and a stale session cannot issue them", async () => {
  const fresh = await grant(undefined, 898);
  const stale = await grant(undefined, 900);
  assert.equal((await submit(fresh, codes, fresh.form)).statusCode, 200);
  const before = await protectedRows(stale.context.userId);
  requirePrompt(await submit(stale, codes, stale.form));
  assert.deepEqual(await protectedRows(stale.context.userId), before);
});

for (const outcome of ["expire", "revoke"] as const) {
  const reason = outcome === "expire" ? "freshness expires" : "the owner session is revoked";
  test(`registration stays unchanged when ${reason} during the settings lock wait`, async () => {
    const [owner] = await pool`update users set email_verified=true,onboarding_completed_at=now()
      where id=(select owner_user_id from application_settings) returning id`;
    assert(owner);
    const actor = await grant(owner.id, outcome === "expire" ? 898 : 0);
    const settings = async () => pool`select registration_mode,xmin::text as revision,
      (select count(*) from security_events where event_type='registration_mode_change') as events
      from application_settings`;
    const before = await settings();
    const original = before[0]?.registration_mode;
    const registrationMode = { original, value: original === "open" ? "disabled" : "open" };
    await blocked(
      actor,
      "settings",
      () => submit(actor, "/api/v1/admin/registration", { registrationMode }, "PATCH"),
      outcome,
    );
    assert.deepEqual(await settings(), before);
  });
}

async function confirmedCodes() {
  const { context } = await grant();
  const first = await service.write(context, { kind: "issue" }, budget());
  await service.confirm(context, first.setVersion, budget());

  return { setVersion: first.setVersion, userId: context.userId };
}

for (const action of ["issue", "regenerate", "repair"] as const) {
  for (const outcome of ["expire", "revoke"] as const) {
    const reason = outcome === "expire" ? "freshness expires" : "the session is revoked";
    test(`recovery code ${action} requests leave codes unchanged when ${reason} during a lock wait`, async () => {
      const initial = action === "issue" ? undefined : await confirmedCodes();
      if (action === "repair" && initial)
        await pool`delete from recovery_codes where user_id=${initial.userId} and slot=2`;
      const actor = await grant(initial?.userId, outcome === "expire" ? 898 : 0);
      const { userId } = actor.context;
      let payload: object = actor.form;
      if (action === "repair") payload = { ...actor.form, confirmed: true };
      if (action === "regenerate")
        payload = { confirmed: true, expectedSetVersion: initial?.setVersion };
      const before = await protectedRows(userId);
      const url = action === "issue" ? codes : `${codes}/${action}`;
      const lock = outcome === "revoke" || action === "issue" ? "session" : "codes";
      await blocked(actor, lock, () => submit(actor, url, payload), outcome);
      const expected =
        outcome === "revoke" ? before.filter((row) => row.id !== actor.context.sessionId) : before;
      assert.deepEqual(Array.from(await protectedRows(userId)), Array.from(expected));
    });
  }
}

async function emailFixture(age: number) {
  const { userId } = await confirmedCodes();
  const actor = await grant(userId, age);
  const replacementEmail = `${randomUUID()}@example.invalid`;
  const body = { ...actor.form, replacementEmail };
  const flow = { ip: "192.0.2.218", replacementEmail, session: actor.context };

  return { actor, body, flow };
}

for (const step of ["current", "replacement", "finish"] as const) {
  test(`email change rechecks freshness after the ${step} step lock wait`, async () => {
    // Leave four seconds for OTP setup and the wait, below the five-second lock timeout.
    const { actor, body, flow } = await emailFixture(896);
    const { context } = actor;
    const { replacementEmail } = body;
    const before = await protectedRows(context.userId);
    if (step === "current") {
      await blocked(actor, "session", () => submit(actor, `${emailChange}/current-codes`, body));
    } else {
      const current = await identity.issue({ ...flow, kind: "email-change-current" }, budget());
      assert(current);
      if (step === "replacement") {
        // The current code is consumed before the replacement address is locked.
        const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "email", replacementEmail);
        await pool`insert into otp_limits(scope,identifier) values('email',${key})`;
        await blocked(actor, key, () =>
          submit(actor, `${emailChange}/replacement-codes`, { ...body, currentCode: current.code }),
        );
      } else {
        const next = await identity.issue(
          { ...flow, kind: "email-change-new" },
          budget(),
          current.code,
        );
        assert(next);
        // Only the account update locks recovery codes, after consuming the replacement proof.
        await blocked(actor, "codes", () =>
          submit(actor, emailChange, { ...body, code: next.code, confirmed: true }),
        );
      }
    }
    assert.deepEqual(await protectedRows(context.userId), before);
    const proofs = await pool`select id from verifications where identifier in
      (${identifier(context.email, "email-change-current")},${identifier(replacementEmail, "email-change-new")})`;
    assert.equal(proofs.length, 0);
  });
}

test("email change rejects a session revoked after replacement proof consumption", async () => {
  const { actor, body, flow } = await emailFixture(0);
  const { email, sessionId, userId } = actor.context;
  const current = await identity.issue({ ...flow, kind: "email-change-current" }, budget());
  assert(current);
  const next = await identity.issue({ ...flow, kind: "email-change-new" }, budget(), current.code);
  assert(next);
  const proof = identifier(body.replacementEmail, "email-change-new");
  const hasProof = async () => {
    const rows = await pool`select 1 from verifications where identifier=${proof}`;
    return rows.length > 0;
  };
  assert(await hasProof());
  const before = await protectedRows(userId);
  // Consumption locks only the replacement address. The final transaction needs both.
  await blocked(
    actor,
    accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email),
    () => submit(actor, emailChange, { ...body, code: next.code, confirmed: true }),
    "revoke",
    async () => assert.equal(await hasProof(), false),
  );
  assert.equal(await hasProof(), false);
  assert.deepEqual(
    Array.from(await protectedRows(userId)),
    before.filter((row) => row.id !== sessionId),
  );
});

test("ordinary actions and cookie renewal remain available without refreshing the session", async () => {
  const actor = await grant(undefined, 901);
  const other = await grant(actor.context.userId);
  const { headers, form } = actor;
  for (const url of ["/api/v1/sessions", "/api/v1/users/me/security-events", `${codes}/status`]) {
    assert.equal((await app.inject({ headers, url })).statusCode, 200);
  }
  assert.equal(
    (await submit(actor, "/api/v1/users/me/display-name", { ...form, name: "Updated" }, "PATCH"))
      .statusCode,
    200,
  );
  assert.equal(
    (await submit(actor, `/api/v1/sessions/${other.context.sessionId}/revoke`, { confirmed: true }))
      .statusCode,
    200,
  );
  for (const mode of ["renew", "cookie-only"]) {
    assert.equal((await submit(actor, "/api/v1/sessions/current/renew", { mode })).statusCode, 200);
    requirePrompt(await submit(actor, codes, form));
  }
  assert.equal(
    (await submit(actor, "/api/v1/sessions/current/sign-out", { confirmed: true })).statusCode,
    200,
  );
});
