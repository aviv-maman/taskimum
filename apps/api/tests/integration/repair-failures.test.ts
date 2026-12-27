import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import { test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { createDatabase } from "../../src/db/client.ts";
import { applicationSettings } from "../../src/db/schema/application-settings.ts";
import { recoveryCodes } from "../../src/db/schema/auth.ts";
import { AuthUnavailable } from "../../src/modules/auth/auth.service.ts";
import { createIdentityService } from "../../src/modules/auth/identity.service.ts";
import { createRecoveryService } from "../../src/modules/auth/recovery.service.ts";
import { SessionRejected } from "../../src/modules/auth/session-guard.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, damagedAccount, database, env, pool, prepareRecovery, records, service, sessions } =
  recoveryFixture();
const repair = { confirmed: true, kind: "repair" } as const;

test.beforeAll(prepareRecovery);
test.afterAll(() => database.close());

async function ids(userId: string) {
  return (await records(userId)).map((row) => row.id).sort();
}

test("a surviving code cannot start account recovery while repair is required", async () => {
  const { context, first } = await damagedAccount();
  const [surviving] = first.codes;
  assert(surviving);
  const identity = createIdentityService(database.db, env);
  const message = await identity.issue(
    {
      email: context.email,
      ip: "192.0.2.185",
      kind: "account-recovery",
      recoveryCode: surviving,
      replacementEmail: `${randomUUID()}@example.invalid`,
    },
    budget(),
  );
  assert(message === undefined);
  assert.equal((await service.status(context, budget())).status, "inconsistent");
});

for (const change of ["unverified", "revoked", "rotated"] as const) {
  test(`repair rejects a previously authenticated session after it becomes ${change}`, async () => {
    const { context } = await damagedAccount();
    const before = await ids(context.userId);
    if (change === "unverified") {
      await pool`update users set email_verified=false where id=${context.userId}`;
    } else if (change === "revoked") {
      await pool`delete from sessions where id=${context.sessionId}`;
    } else {
      await sessions.replace(context, { ...context, kind: "sign-in" }, {}, budget());
    }
    await assert.rejects(service.write(context, repair, budget()), SessionRejected);
    assert.deepEqual(await ids(context.userId), before);
  });
}

for (const missing of [true, false]) {
  test(`repair fails closed for ${missing ? "missing" : "inconsistent"} ownership`, async () => {
    const { context } = await damagedAccount();
    const before = await ids(context.userId);
    const limits = budget();
    let injected = false;
    await assert.rejects(
      service.write(context, repair, {
        ...limits,
        async beforeStatement(tx) {
          await limits.beforeStatement(tx);
          if (injected) return;
          // Only change the first (owner) read. Keep the independent account join and
          // database constraints intact, including for other tests sharing the singleton.
          const lookup = tx
            .select({ id: sql<string>`${context.userId}::uuid` })
            .from(applicationSettings)
            .limit(missing ? 0 : 1);
          mock.method(
            tx,
            "select",
            () => {
              injected = true;
              return { from: () => lookup };
            },
            { times: 1 },
          );
        },
      }),
      (error: unknown) => error instanceof AuthUnavailable && !error.uncertain,
    );
    assert(injected);
    assert.deepEqual(await ids(context.userId), before);
  });
}

test("an unavailable database cannot establish a repairable set", async () => {
  const { context } = await damagedAccount();
  const before = await ids(context.userId);
  const offline = createDatabase(env);
  await offline.close();
  const unavailable = createRecoveryService(offline.db, () => {});
  await assert.rejects(unavailable.status(context, budget()), AuthUnavailable);
  await assert.rejects(unavailable.write(context, repair, budget()), AuthUnavailable);
  assert.deepEqual(await ids(context.userId), before);
});

test("a timeout reading the damaged rows never authorizes repair", async () => {
  const { context } = await damagedAccount();
  const before = await ids(context.userId);
  await pool.begin(async (tx) => {
    await tx`select id from recovery_codes where user_id=${context.userId} for update`;
    const limits = budget();
    const blocked = {
      ...limits,
      async beforeStatement(connection: Parameters<typeof limits.beforeStatement>[0]) {
        await limits.beforeStatement(connection);
        await connection.execute(sql`set local lock_timeout='100ms'`);
      },
    };
    await assert.rejects(service.status(context, blocked), AuthUnavailable);
    await assert.rejects(service.write(context, repair, blocked), AuthUnavailable);
  });
  assert.deepEqual(await ids(context.userId), before);
  assert.equal((await service.status(context, budget())).status, "inconsistent");
});

test("a slot collision during repair rolls the whole replacement back", async () => {
  const { context } = await damagedAccount();
  const userId = context.userId;
  const before = await ids(userId);
  const limits = budget();
  let collision = false;
  await assert.rejects(
    service.write(context, repair, {
      ...limits,
      async beforeStatement(tx) {
        await limits.beforeStatement(tx);
        const [row] = await tx.execute(
          sql`select exists(select from recovery_codes where user_id=${userId}) as present`,
        );
        if (!row || row.present) return;
        await tx.insert(recoveryCodes).values({ codeDigest: Buffer.alloc(32), slot: 10, userId });
        collision = true;
      },
    }),
    AuthUnavailable,
  );
  assert(collision);
  assert.deepEqual(await ids(userId), before);
});
