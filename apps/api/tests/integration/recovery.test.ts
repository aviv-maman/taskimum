import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import { buildApp } from "../../src/app.ts";
import { recoveryCodes } from "../../src/db/schema/auth.ts";
import { recoverySet } from "../../src/modules/auth/auth.schemas.ts";
import { AuthUnavailable } from "../../src/modules/auth/auth.service.ts";
import { createDelivery, type Message } from "../../src/modules/auth/delivery.ts";
import { recoveryRoutes } from "../../src/modules/auth/recovery.routes.ts";
import { CodesChanged, createRecoveryService } from "../../src/modules/auth/recovery.service.ts";
import { matchCode } from "../../src/modules/auth/recovery-codes.ts";
import { authEvents } from "../../src/modules/auth/security-events.ts";
import { SessionRejected } from "../../src/modules/auth/session-guard.ts";
import { lostCommit } from "./lost-commit.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, database, env, grant, pool, prepareRecovery, records, service, sessions } =
  recoveryFixture();

test.beforeAll(prepareRecovery);
test.afterAll(() => database.close());
const path = "/api/v1/recovery-codes";
const complete = "/api/v1/users/me/onboarding/complete";
const rename = "/api/v1/users/me/display-name";
const issue = { kind: "issue" } as const;
const repair = { confirmed: true, kind: "repair" } as const;

test("only one issuance or regeneration commits and confirmation uses the current set", async () => {
  const { context } = await grant();
  const { userId } = context;
  assert.equal((await service.status(context, budget())).status, "unissued");
  const results = await Promise.allSettled([
    service.write(context, issue, budget()),
    service.write(context, issue, budget()),
  ]);
  const success = results.find((result) => result.status === "fulfilled");
  assert(
    success &&
      results.some(
        (result) => result.status === "rejected" && result.reason instanceof CodesChanged,
      ),
  );
  const first = success.value;
  const rows = await records(userId);
  assert(first.codes.every((code) => matchCode(code, userId, rows)));
  const action = {
    confirmed: true,
    expectedSetVersion: first.setVersion,
    kind: "regenerate",
  } as const;
  const replacement = await Promise.allSettled([
    service.write(context, action, budget()),
    service.write(context, action, budget()),
  ]);
  const second = replacement.find((result) => result.status === "fulfilled");
  assert(
    second &&
      replacement.some(
        (result) => result.status === "rejected" && result.reason instanceof CodesChanged,
      ),
  );
  const current = await records(userId);
  assert(current.every((row) => rows.every((old) => old.id !== row.id)));
  assert(first.codes.every((code) => !matchCode(code, userId, current)));
  await assert.rejects(service.confirm(context, first.setVersion, budget()), CodesChanged);

  const confirm = () => service.confirm(context, second.value.setVersion, budget());
  await Promise.all([confirm(), confirm()]);

  const stamp = async () =>
    (await pool`select onboarding_completed_at::text as stamp from users where id=${userId}`)[0]
      ?.stamp;
  const initial = await stamp();
  assert(initial);
  await confirm();
  await service.rename(context, "User", budget());
  assert.equal(await stamp(), initial);
  await pool`delete from recovery_codes where user_id=${userId}`;
  assert.equal((await service.status(context, budget())).status, "inconsistent");
  await assert.rejects(service.write(context, issue, budget()), CodesChanged);
});

test("repair rechecks freshness after locking and refuses stale or incomplete proof", async () => {
  const { context } = await grant();
  const { userId } = context;
  await assert.rejects(service.write(context, repair, budget()), CodesChanged);
  const first = await service.write(context, issue, budget());
  await pool`delete from recovery_codes where user_id=${userId} and slot=1`;
  const rows = await records(userId);
  assert(first.codes.every((code) => !matchCode(code, userId, rows)));
  const stale = await grant(userId, 899);
  await pool.begin(async (tx) => {
    await tx`select id from recovery_codes where user_id=${userId} for update`;
    const result = assert.rejects(
      service.write(stale.context, repair, budget()),
      (error: unknown) =>
        error instanceof SessionRejected && error.code === "REAUTHENTICATION_REQUIRED",
    );
    await tx`select pg_sleep(1.1)`;
    await tx.rollback();
    await result;
  });
  const results = await Promise.allSettled([
    service.write(context, repair, budget()),
    service.write(context, repair, budget()),
  ]);
  assert(
    results.some((result) => result.status === "rejected" && result.reason instanceof CodesChanged),
  );
  assert(results.some((result) => result.status === "fulfilled"));
  assert.equal((await service.status(context, budget())).status, "complete");
});

test("repair rolls back database failures and withholds codes on interrupted commit", async () => {
  const { context } = await grant();
  const { userId } = context;
  await service.write(context, issue, budget());
  await pool`delete from recovery_codes where user_id=${userId} and slot=1`;
  const ids = async () => (await records(userId)).map((row) => row.id).sort();
  const damaged = await ids();
  const limits = budget();
  let failedAfterDelete = false;
  await assert.rejects(
    service.write(context, repair, {
      ...limits,
      async beforeStatement(tx) {
        await limits.beforeStatement(tx);
        if (
          !(
            await tx
              .select({ id: recoveryCodes.id })
              .from(recoveryCodes)
              .where(eq(recoveryCodes.userId, userId))
          ).length
        ) {
          failedAfterDelete = true;
          await tx.execute(sql`select 1/0`);
        }
      },
    }),
    AuthUnavailable,
  );
  assert(failedAfterDelete);
  assert.deepEqual(await ids(), damaged);
  const fault = await lostCommit(env);
  try {
    const interrupted = createRecoveryService(fault.db, () => {});
    await assert.rejects(
      interrupted.write(context, repair, budget()),
      (error: unknown) => error instanceof AuthUnavailable && error.uncertain,
    );
    assert.equal((await service.status(context, budget())).status, "complete");
    await assert.rejects(service.write(context, repair, budget()), CodesChanged);
  } finally {
    await fault.close();
  }
});

test("lost commit acknowledgements withhold recovery sets without replay", async () => {
  const { context } = await grant();
  const fault = await lostCommit(env);
  try {
    const interrupted = createRecoveryService(fault.db, () => {});

    const uncertain = (error: unknown) => error instanceof AuthUnavailable && error.uncertain;
    await assert.rejects(interrupted.write(context, issue, budget()), uncertain);
    const status = await service.status(context, budget());
    assert(status.status === "complete");
    await assert.rejects(
      interrupted.write(
        context,
        { confirmed: true, expectedSetVersion: status.setVersion, kind: "regenerate" },
        budget(),
      ),
      uncertain,
    );
    const updated = await service.status(context, budget());
    assert(updated.status === "complete" && updated.setVersion !== status.setVersion);
  } finally {
    await fault.close();
  }
});

test("onboarding binds forms to the initiating session and notifications contain no codes", async () => {
  const app = buildApp(env);
  const sent: Message[] = [];
  const delivery = createDelivery(
    async (message) => {
      sent.push(message);
      return "failed";
    },
    () => {},
  );
  app.register(recoveryRoutes, {
    delivery,
    env,
    events: authEvents(database.db, () => {}),
    fromNext: () => false,
    service,
    sessions,
  });
  try {
    const { context, headers, form } = await grant();
    const other = await grant();

    const post = (url: string, payload: object, h = headers) =>
      app.inject({ headers: h, method: url === rename ? "PATCH" : "POST", payload, url });
    for (const [url, body] of [
      [path, form],
      [complete, form],
      [rename, { ...form, name: "Other" }],
    ] as const) {
      const stale = await post(url, body, other.headers);
      assert.equal(stale.statusCode, 409);
      assert.equal(stale.json().code, "SESSION_CHANGED");
    }
    assert.equal(
      (await post(path, form, { ...headers, origin: "https://example.invalid" })).statusCode,
      403,
    );
    assert.equal(
      (await post(rename, { ...form, name: "  \u05d0\u05d1 " })).json().name,
      "\u05d0\u05d1",
    );
    const result = await post(path, form);
    assert.equal(result.statusCode, 200);
    assert.equal(result.headers["cache-control"], "no-store");
    const first = recoverySet.safeParse(result.json());
    assert(first.success);
    const status = await app.inject({ headers, method: "GET", url: `${path}/status` });
    assert.deepEqual(Object.keys(status.json()).sort(), ["setVersion", "status"]);
    assert.equal((await post(complete, form)).statusCode, 409);
    assert.equal(
      (await post(complete, { ...form, expectedSetVersion: first.data.setVersion })).statusCode,
      200,
    );
    const regenerate = { confirmed: true, expectedSetVersion: first.data.setVersion };
    const second = await post(`${path}/regenerate`, regenerate);
    assert.equal(second.statusCode, 200);
    assert.equal(
      (await post(`${path}/regenerate`, regenerate)).json().code,
      "RECOVERY_CODES_CHANGED",
    );
    await pool`delete from recovery_codes where user_id=${context.userId} and slot=2`;
    assert.equal((await post(`${path}/repair`, { ...form, confirmed: true })).statusCode, 200);
    await delivery.close();
    assert(
      sent.length === 2 &&
        sent.every(
          (m) => m.kind === "codes-replaced" && m.email === context.email && !("code" in m),
        ),
    );
    const events =
      await pool`select metadata from security_events where user_id=${context.userId} and event_type='recovery_codes_regenerate' and outcome='success'`;
    assert(events.length === 2 && events.every((event) => event.metadata === null));
    const [owner] = await pool<
      { id: string }[]
    >`select owner_user_id as id from application_settings`;
    assert(owner);
    await pool`update users set email_verified=true where id=${owner.id}`;
    const admin = await grant(owner.id);
    assert.equal((await post(complete, admin.form, admin.headers)).statusCode, 200);
    assert.equal((await post(path, admin.form, admin.headers)).statusCode, 403);
  } finally {
    await delivery.close();
    await app.close();
  }
});

test("a failed replacement rolls back deletion and preserves every session", async () => {
  const { context } = await grant();
  const second = await grant(context.userId);
  const first = await service.write(context, issue, budget());
  const interrupted = budget();
  let removed = false;
  const failure = {
    ...interrupted,
    async beforeStatement(tx: Parameters<typeof interrupted.beforeStatement>[0]) {
      await interrupted.beforeStatement(tx);
      const rows = await tx
        .select({ id: recoveryCodes.id })
        .from(recoveryCodes)
        .where(eq(recoveryCodes.userId, context.userId));
      if (!rows.length) {
        removed = true;
        throw new Error("Simulated write failure");
      }
    },
  };
  await assert.rejects(
    service.write(
      context,
      { confirmed: true, expectedSetVersion: first.setVersion, kind: "regenerate" },
      failure,
    ),
    AuthUnavailable,
  );
  assert(removed);
  const current = await service.status(second.context, budget());
  assert(current.status === "complete" && current.setVersion === first.setVersion);
  const rows = await records(context.userId);
  assert(first.codes.every((code) => matchCode(code, context.userId, rows)));
  assert.equal((await service.status(context, budget())).status, "complete");
});
test("a revoked or expired initiating session cannot issue codes", async () => {
  const stale = await grant(undefined, 900);
  await assert.rejects(
    service.write(stale.context, issue, budget()),
    (e: unknown) => e instanceof SessionRejected && e.code === "REAUTHENTICATION_REQUIRED",
  );
  const { context } = await grant();
  const attempt = await pool.begin(async (tx) => {
    await tx`select id from users where id=${context.userId} for update`;
    const pending = assert.rejects(service.write(context, issue, budget()), SessionRejected);
    await tx`delete from sessions where id=${context.sessionId}`;
    return { pending };
  });
  await attempt.pending;
  assert.equal((await records(context.userId)).length, 0);
});
