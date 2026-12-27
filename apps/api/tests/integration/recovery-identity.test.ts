import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { buildApp } from "../../src/app.ts";
import { sessions as sessionRows } from "../../src/db/schema/auth.ts";
import { recoverySet } from "../../src/modules/auth/auth.schemas.ts";
import { AuthUnavailable, Throttled } from "../../src/modules/auth/auth.service.ts";
import { createDelivery, type Message } from "../../src/modules/auth/delivery.ts";
import { ownerAddress } from "../../src/modules/auth/identity.repository.ts";
import { identityRoutes } from "../../src/modules/auth/identity.routes.ts";
import { createIdentityService } from "../../src/modules/auth/identity.service.ts";
import { accountKey, identifier } from "../../src/modules/auth/otp.ts";
import { recoverOwner } from "../../src/modules/auth/owner-recovery.ts";
import { matchCode } from "../../src/modules/auth/recovery-codes.ts";
import { authEvents } from "../../src/modules/auth/security-events.ts";
import { lostCommit } from "./lost-commit.ts";
import { list, startMailpit } from "./mailpit.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, database, env, grant, pool, prepareRecovery, records, service, sessions } =
  recoveryFixture();

test.beforeAll(prepareRecovery);
test.afterAll(() => database.close());

const identity = createIdentityService(database.db, env);

const address = () => `${randomUUID()}@example.invalid`;
const ip = "192.0.2.199";

async function age(email: string) {
  const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email);
  await pool`update otp_limits set request_times=array(select x-interval '61 seconds' from unnest(request_times) x) where identifier=${key}`;
}

async function recovery() {
  const { context } = await grant();
  const first = await service.write(context, { kind: "issue" }, budget());
  const [recoveryCode, other] = first.codes;
  assert(recoveryCode && other);
  const flow = {
    email: context.email,
    ip,
    kind: "account-recovery" as const,
    recoveryCode,
    replacementEmail: address(),
  };
  return { context, first, flow, other };
}
test("regular recovery charges both submissions and commits replacement, revocation and verification together", async () => {
  const { context, flow, first } = await recovery();
  await grant(context.userId);
  const mail = await identity.issue(flow, budget());
  assert(mail?.kind === "account-recovery" && mail.email === flow.replacementEmail);
  assert.equal((await records(context.userId)).length, 10);
  const result = await identity.finish(flow, mail.code, budget());
  assert(result?.recovery && result.recovery.setVersion !== first.setVersion);
  assert(result.userId === context.userId);
  const [row] =
    await pool`select email,email_verified,auth_version::text as version from users where id=${context.userId}`;
  assert(row?.email === flow.replacementEmail && row.email_verified && row.version === "1");
  assert.equal((await pool`select id from sessions where user_id=${context.userId}`).length, 0);
  const updated = await records(context.userId);
  assert(first.codes.every((code) => !matchCode(code, context.userId, updated)));
  const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "recovery_email", context.email);
  const [charges] =
    await pool`select cardinality(request_times) as n from otp_limits where identifier=${key}`;
  assert.equal(charges?.n, 2);
  assert(!(await identity.finish(flow, mail.code, budget())));
});
test("another saved code, regenerated set and stale account cannot authorize replacement", async () => {
  const { context, flow, other, first } = await recovery();
  const message = await identity.issue(flow, budget());
  assert(message);
  assert(!(await identity.finish({ ...flow, recoveryCode: other }, message.code, budget())));
  await age(flow.replacementEmail);
  const second = await identity.issue(flow, budget());
  assert(second);
  await service.write(
    context,
    { confirmed: true, expectedSetVersion: first.setVersion, kind: "regenerate" },
    budget(),
  );
  assert(!(await identity.finish(flow, second.code, budget())));
  assert(!(await identity.issue({ ...flow, replacementEmail: address() }, budget())));
});
test("replacement cooldown consumes the current proof and requires a fresh email change sequence", async () => {
  const { context, flow } = await recovery();
  const current = {
    ip: "192.0.2.151",
    kind: "email-change-current" as const,
    replacementEmail: flow.replacementEmail,
    session: context,
  };
  const next = { ...current, kind: "email-change-new" as const };
  // A different purpose shares the same destination cooldown.
  assert(await identity.issue({ ...flow, ip: current.ip }, budget()));
  const initial = await identity.issue(current, budget());
  assert(initial);
  await assert.rejects(identity.issue(next, budget(), initial.code), Throttled);
  const spent = identifier(context.email, current.kind);
  assert.equal((await pool`select id from verifications where identifier=${spent}`).length, 0);

  await age(next.replacementEmail);
  assert.equal(await identity.issue(next, budget()), null);
  await age(context.email);
  const fresh = await identity.issue(current, budget());
  assert(fresh);
  const replacement = await identity.issue(next, budget(), fresh.code);
  assert(replacement?.email === next.replacementEmail);
});
test("ordinary change requires the current proof and preserves the session deadline across resends", async () => {
  const { context } = await grant(undefined, 700);
  const current = {
    ip,
    kind: "email-change-current" as const,
    replacementEmail: address(),
    session: context,
  };
  const next = { ...current, kind: "email-change-new" as const };
  assert((await identity.issue(next, budget())) === null);
  const initial = await identity.issue(current, budget());
  assert(initial?.email === context.email);
  const [before] =
    await pool`select authorization_expires_at::text as deadline,expires_at=authorization_expires_at as capped from verifications where identifier=${identifier(context.email, current.kind)}`;
  assert(before?.capped);
  const message = await identity.issue(next, budget(), initial.code);
  assert(message?.email === next.replacementEmail);
  await age(next.replacementEmail);
  const replacement = await identity.issue(next, budget());
  assert(replacement && replacement.code !== message.code);
  const [after] =
    await pool`select authorization_expires_at::text as deadline from verifications where identifier=${identifier(next.replacementEmail, next.kind)}`;
  assert(before.deadline === after?.deadline);
  const done = await identity.finish(next, replacement.code, budget());
  assert(done?.recovery && done.userId === context.userId);
});
test("owner recovery uses the installation scope and requires operator approval", async () => {
  const email = await ownerAddress(database.db);
  const flow = { email, ip: null, kind: "owner-recovery" as const, replacementEmail: address() };
  const message = await identity.issue(flow, budget());
  assert(message?.kind === "owner-recovery");
  assert(!(await identity.finish(flow, message.code, budget(), async () => false)));
  assert((await ownerAddress(database.db)) === email);
  await age(flow.replacementEmail);
  const second = await identity.issue(flow, budget());
  assert(second);
  const done = await identity.finish(flow, second.code, budget(), async () => true);
  assert(done?.recovery === null && (await ownerAddress(database.db)) === flow.replacementEmail);
  const [row] =
    await pool`select cardinality(request_times) as n from otp_limits where scope='owner_cli'`;
  assert.equal(row?.n, 2);
});
test("HTTP recovery has a generic public response and notifies both addresses only after commit", async () => {
  const { context, flow } = await recovery();
  const app = buildApp(env);
  const sent: Message[] = [];
  const delivery = createDelivery(
    async (message) => {
      sent.push(message);
      return "accepted";
    },
    () => {},
  );
  app.register(identityRoutes, {
    delivery,
    env,
    events: authEvents(database.db, () => {}),
    fromNext: () => false,
    service: identity,
    sessions,
  });

  const post = (path: string, payload: object) =>
    app.inject({
      headers: { origin: env.APP_URL },
      method: "POST",
      payload,
      url: `/api/v1/auth/${path}`,
    });
  try {
    const { email, recoveryCode, replacementEmail } = flow;
    const body = { email, recoveryCode, replacementEmail };
    const denied = await post("account-recovery-codes", {
      ...body,
      email: address(),
      replacementEmail: address(),
    });
    const issued = await post("account-recovery-codes", body);
    assert(issued.statusCode === 202 && issued.body === denied.body);
    await new Promise<void>((resolve) => setImmediate(resolve));
    const [mail] = sent;
    assert(mail?.kind === "account-recovery");
    const done = await post("account-recoveries", { ...body, code: mail.code, confirmed: true });
    assert(done.statusCode === 200 && done.headers["cache-control"] === "no-store");
    assert(recoverySet.safeParse(done.json().recovery).success);
    await delivery.close();
    assert(
      sent.length === 3 &&
        sent[1]?.email === context.email &&
        sent[2]?.email === replacementEmail &&
        sent.slice(1).every((m) => !("code" in m)),
    );
  } finally {
    await delivery.close();
    await app.close();
  }
});

test("rollback after session deletion preserves access and saved codes but spends the email proof", async () => {
  const { flow, context, first } = await recovery();
  const message = await identity.issue(flow, budget());
  assert(message);
  const base = budget();
  let reached = false;
  const failure = {
    ...base,
    async beforeStatement(tx: Parameters<typeof base.beforeStatement>[0]) {
      await base.beforeStatement(tx);
      const rows = await tx
        .select({ id: sessionRows.id })
        .from(sessionRows)
        .where(eq(sessionRows.id, context.sessionId));
      if (!rows.length) {
        reached = true;
        throw new Error("Simulated failure after revocation");
      }
    },
  };
  await assert.rejects(identity.finish(flow, message.code, failure), AuthUnavailable);
  assert(reached);
  const state = await service.status(context, budget());
  assert(state.status === "complete" && state.setVersion === first.setVersion);
  assert(!(await identity.finish(flow, message.code, budget())));
});
test("lost final commit acknowledgement withholds the new set without repeating recovery", async () => {
  const { flow, context } = await recovery();
  const message = await identity.issue(flow, budget());
  assert(message);
  const fault = await lostCommit(env, 1);
  try {
    const operation = createIdentityService(fault.db, env);
    await assert.rejects(
      operation.finish(flow, message.code, budget()),
      (error: unknown) => error instanceof AuthUnavailable && error.uncertain,
    );
    const [row] =
      await pool`select email,auth_version::text as version from users where id=${context.userId}`;
    assert(row?.email === flow.replacementEmail && row.version === "1");
    assert.equal((await records(context.userId)).length, 10);
  } finally {
    await fault.close();
  }
});
test("competing recoveries of the same account accept a single destination", async () => {
  const { flow } = await recovery();
  const other = { ...flow, replacementEmail: address() };
  const [a, b] = await Promise.all([
    identity.issue(flow, budget()),
    identity.issue(other, budget()),
  ]);
  assert(a && b);
  const results = await Promise.all([
    identity.finish(flow, a.code, budget()),
    identity.finish(other, b.code, budget()),
  ]);
  assert(results.filter(Boolean).length === 1);
});
test("saved code limits charge unknown accounts without consuming the sign-in budget", async () => {
  const email = address();
  const { flow } = await recovery();
  const input = { ...flow, email, ip: "192.0.2.152" };
  for (let i = 0; i < 10; i++)
    assert(!(await identity.issue({ ...input, replacementEmail: address() }, budget())));
  await assert.rejects(
    identity.issue({ ...input, replacementEmail: address() }, budget()),
    Throttled,
  );
  const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email);
  assert.equal((await pool`select id from otp_limits where identifier=${key}`).length, 0);
});

test("the owner command verifies a Mailpit code, requires confirmation and notifies the original address", async () => {
  const close = await startMailpit([]);
  try {
    const previous = await ownerAddress(database.db);
    const replacement = address();
    let step = 0;
    let code = "";
    const reports: string[] = [];
    const result = await recoverOwner(
      env,
      new AbortController().signal,
      async (label) => {
        step++;
        if (step === 1) return replacement;
        if (step === 2) {
          const [mail] = await list();
          assert(mail?.To[0]?.Address === replacement);
          const body = await (
            await fetch(`http://127.0.0.1:8026/api/v1/message/${mail.ID}`)
          ).json();
          const text = z.object({ Text: z.string() }).safeParse(body);
          assert(text.success);
          const match = /\b[0-9]{6}\b/.exec(text.data.Text);
          assert(match);
          code = match[0];
          return code;
        }
        assert(step === 3 && label.includes(replacement));
        return "CHANGE";
      },
      (text) => reports.push(text),
    );
    assert(result && step === 3 && (await ownerAddress(database.db)) === replacement);
    assert(reports.every((text) => !text.includes(code)));
    const mails = await list();
    assert(mails.length === 2 && mails.some((mail) => mail.To[0]?.Address === previous));
    const [event] =
      await pool`select ip_address, metadata from security_events where event_type='owner_recovery' and outcome='success'`;
    assert(event && event.ip_address === null && event.metadata === null);
  } finally {
    await close();
  }
});
