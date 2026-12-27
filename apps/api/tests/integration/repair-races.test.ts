import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import { createIdentityService } from "../../src/modules/auth/identity.service.ts";
import { CodesChanged } from "../../src/modules/auth/recovery.service.ts";
import { matchCode } from "../../src/modules/auth/recovery-codes.ts";
import { SessionRejected } from "../../src/modules/auth/session-guard.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, damagedAccount, database, env, pool, prepareRecovery, records, service } =
  recoveryFixture();
const identity = createIdentityService(database.db, env);
const repair = { confirmed: true, kind: "repair" } as const;

test.beforeAll(prepareRecovery);
test.afterAll(() => database.close());

// Hold the codes until the first writer has locked the user and the second is waiting on it.
// Email proof consumption doesn't lock codes. Only its final transaction can reach this barrier.
async function overlap<A, B>(userId: string, first: () => Promise<A>, second: () => Promise<B>) {
  const pending = await pool.begin(async (tx) => {
    await tx`select id from recovery_codes where user_id=${userId} for update`;
    async function waitForBlocker(blocker: number) {
      let pid: number | undefined;
      await test.expect
        .poll(
          async () => {
            // New connections may be absent from this transaction's activity snapshot.
            const [row] = await tx<{ pid: number }[]>`select pid from pg_locks
              where not granted and ${blocker}::int=any(pg_blocking_pids(pid))`;
            pid = row?.pid;

            return pid !== undefined;
          },
          { intervals: [5, 10], timeout: 2000 },
        )
        .toBe(true);
      assert(pid);

      return pid;
    }
    const [holder] = await tx`select pg_backend_pid() as pid`;
    assert(holder);
    const a = first();
    const firstPid = await waitForBlocker(holder.pid);
    const b = second();
    await waitForBlocker(firstPid);

    return { a, b };
  });

  return Promise.all([pending.a, pending.b] as const);
}

for (const repairFirst of [false, true]) {
  const order = repairFirst ? "before" : "after";

  test(`repair ${order} stale regeneration preserves the repaired set`, async () => {
    const { context, first } = await damagedAccount();
    const regenerate = {
      confirmed: true,
      expectedSetVersion: first.setVersion,
      kind: "regenerate",
    } as const;
    const replace = () => service.write(context, repair, budget());
    const stale = () => assert.rejects(service.write(context, regenerate, budget()), CodesChanged);
    const id = context.userId;
    const repaired = repairFirst
      ? (await overlap(id, replace, stale))[0]
      : (await overlap(id, stale, replace))[1];
    const rows = await records(id);
    assert(repaired.setVersion !== first.setVersion);
    assert(repaired.codes.every((code) => matchCode(code, id, rows)));
    assert(first.codes.every((code) => !matchCode(code, id, rows)));
  });

  test(`repair ${order} email replacement leaves only the new address's codes valid`, async () => {
    const { context, first } = await damagedAccount();
    const current = {
      ip: "192.0.2.184",
      kind: "email-change-current" as const,
      replacementEmail: `${randomUUID()}@example.invalid`,
      session: context,
    };
    const next = { ...current, kind: "email-change-new" as const };
    const proof = await identity.issue(current, budget());
    assert(proof);
    const message = await identity.issue(next, budget(), proof.code);
    assert(message);
    const change = () => identity.finish(next, message.code, budget());
    const replace = () => service.write(context, repair, budget());
    const id = context.userId;
    let result: Awaited<ReturnType<typeof change>>;
    let repaired: Awaited<ReturnType<typeof replace>> | undefined;
    if (repairFirst) {
      [repaired, result] = await overlap(id, replace, change);
    } else {
      [result] = await overlap(id, change, () => assert.rejects(replace(), SessionRejected));
    }
    assert(result?.recovery);
    const rows = await records(id);
    assert(result.recovery.codes.every((code) => matchCode(code, id, rows)));
    assert(first.codes.every((code) => !matchCode(code, id, rows)));
    if (repaired) assert(repaired.codes.every((code) => !matchCode(code, id, rows)));
    const [user] = await pool`select email,auth_version::text as version from users where id=${id}`;
    assert(user?.email === next.replacementEmail && user.version === "1");
    assert.equal((await pool`select id from sessions where user_id=${id}`).length, 0);
  });
}
