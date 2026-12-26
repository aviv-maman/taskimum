import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { buildApi } from "../../src/app.ts";
import { cleanup } from "../../src/db/cleanup.ts";
import { changeMode } from "../../src/modules/auth/administration.service.ts";
import { AuthUnavailable } from "../../src/modules/auth/auth.service.ts";
import { identifier } from "../../src/modules/auth/otp.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, database, env, grant, pool, prepareRecovery } = recoveryFixture();
const app = buildApi({ ...env, GIT_COMMIT_SHA: "a".repeat(40) }, database);
const path = "/api/v1/admin/registration";
const about = "/api/v1/admin/about";
const activity = "/api/v1/users/me/security-events";
const disable = { original: "open", value: "disabled" } as const;
const payload = { registrationMode: disable };
let owner: string;
test.beforeAll(async () => {
  await prepareRecovery();
  const [row] = await pool`update users set onboarding_completed_at=now(),email_verified=true
   where id=(select owner_user_id from application_settings) returning id`;
  assert(row);
  owner = row.id;
  await pool`update application_settings set registration_mode='open' where id=1`;
});
test.afterAll(async () => {
  await app.close();
});

test("administration rejects missing, incomplete and regular sessions and validates request fields", async () => {
  const regular = await grant();
  const actor = await grant(owner);
  for (const url of [about, path]) {
    assert.equal((await app.inject({ url })).statusCode, 401);
    assert.equal((await app.inject({ headers: regular.headers, url })).statusCode, 403);
    assert.equal(
      (await app.inject({ headers: actor.headers, url: `${url}?extra=true` })).statusCode,
      400,
    );
  }
  await pool`update users set onboarding_completed_at=now() where id=${regular.context.userId}`;
  assert.equal(
    (await app.inject({ headers: regular.headers, method: "PATCH", payload, url: path }))
      .statusCode,
    403,
  );
  const result = await app.inject({ headers: actor.headers, url: about });
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers["cache-control"], "no-store");
  assert.equal(result.json().commit, "a".repeat(12));
  assert.equal(
    (
      await app.inject({
        headers: { ...actor.headers, origin: "https://other.invalid" },
        method: "PATCH",
        payload,
        url: path,
      })
    ).statusCode,
    403,
  );
  for (const body of [
    { ...payload, userId: owner },
    { registrationMode: { ...disable, value: "other" } },
    { registrationMode: { ...disable, extra: true } },
  ])
    assert.equal(
      (await app.inject({ headers: actor.headers, method: "PATCH", payload: body, url: path }))
        .statusCode,
      400,
    );
});

test("owner saves require freshness, compare the original first and commit one event", async () => {
  const { headers } = await grant(owner);
  const patch = (h: typeof headers, body = payload) =>
    app.inject({ headers: h, method: "PATCH", payload: body, url: path });
  const stale = await patch((await grant(owner, 901)).headers);
  assert.equal(stale.statusCode, 403);
  assert.equal(stale.json().code, "REAUTHENTICATION_REQUIRED");
  const start =
    await pool`select count(*) from security_events where event_type='registration_mode_change'`;
  try {
    const responses = await Promise.all([patch(headers), patch(headers)]);
    assert.deepEqual(responses.map((r) => r.statusCode).sort(), [200, 409]);
    const current = await app.inject({ headers, url: path });
    assert.deepEqual(current.json(), { registrationMode: "disabled" });
    const noop = await app.inject({
      headers,
      method: "PATCH",
      payload: { registrationMode: { original: "disabled", value: "disabled" } },
      url: path,
    });
    assert.equal(noop.statusCode, 200);
    const events =
      await pool`select user_id,metadata from security_events where event_type='registration_mode_change' order by created_at desc,id desc`;
    assert.equal(events.length, Number(start[0]?.count) + 1);
    assert.equal(events[0]?.user_id, owner);
    assert.deepEqual(events[0]?.metadata, { newMode: "disabled", previousMode: "open" });
  } finally {
    await pool`update application_settings set registration_mode='open' where id=1`;
  }
});

test("activity limits after filtering, breaks ties by ID and never exposes security metadata", async () => {
  const { context, headers } = await grant(undefined, 901);
  assert.equal((await app.inject({ url: activity })).statusCode, 401);
  assert.equal((await app.inject({ headers, url: `${activity}?userId=${owner}` })).statusCode, 400);
  await pool`insert into security_events(user_id,event_type,outcome,created_at) values
   (${context.userId},'sign_in','success',statement_timestamp()-interval '720 hours'),
   (${owner},'sign_out','success',now()),(null,'sign_in','failure',now())`;
  const initial = await app.inject({ headers, url: activity });
  assert.deepEqual(initial.json(), { events: [], retentionDays: 30 });
  await pool`insert into security_events(user_id,event_type,outcome,created_at,ip_address,request_id)
    select ${context.userId},'session_revoke','success',now(),('192.0.2.'||i)::inet,uuidv7() from generate_series(1,12) i`;
  const result = await app.inject({ headers, url: activity });
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers["cache-control"], "no-store");
  const events = result.json().events;
  assert.equal(events.length, 10);
  assert.deepEqual(
    events.map((e: { ipAddress: string }) => e.ipAddress),
    Array.from({ length: 10 }, (_, i) => `192.0.2.${12 - i}`),
  );
  assert.deepEqual(Object.keys(events[0]).sort(), [
    "browserFamily",
    "createdAt",
    "eventType",
    "ipAddress",
    "osFamily",
    "outcome",
  ]);
  assert.match(events[0].createdAt, /Z$/);
  await pool`delete from sessions where id=${context.sessionId}`;
  assert.equal((await app.inject({ headers, url: activity })).statusCode, 401);
});

test("cleanup respects both session limits, active resend windows and nondefault retention", async () => {
  const { context } = await grant();
  const { userId, sessionId, email } = context;
  await pool`insert into sessions(user_id,token_digest,created_at,updated_at,expires_at) values
    (${userId},${Buffer.alloc(32, 71)},now()-interval '720 hours',now(),now()+interval '1 hour'),
    (${userId},${Buffer.alloc(32, 72)},now()-interval '168 hours',now(),now())`;
  await pool`insert into verifications(identifier,kind,code_digest,user_id,auth_version,
    address_change_digest,created_at,updated_at,expires_at,authorization_expires_at)
    values (${identifier(email)},'sign-in',${Buffer.alloc(32)},${userId},0,
    null,now()-interval '5 minutes',now(),now(),null),
    (${identifier(email, "owner-recovery")},'owner-recovery',${Buffer.alloc(32)},${userId},0,
    ${Buffer.alloc(32)},now()-interval '5 minutes',now(),now(),now()+interval '5 minutes')`;
  await pool`insert into security_events(user_id,event_type,outcome,created_at)
    select ${userId},'sign_in','success',now()-i*interval '1 hour' from generate_series(23,1023) i`;
  assert.equal(await cleanup(pool, 1), "completed");
  const sessions = await pool`select id from sessions where user_id=${userId}`;
  assert.deepEqual(
    sessions.map((row) => row.id),
    [sessionId],
  );
  const proofs = await pool`select kind from verifications where user_id=${userId}`;
  assert.deepEqual(
    proofs.map((row) => row.kind),
    ["owner-recovery"],
  );
  const events = await pool`select id from security_events where user_id=${userId}`;
  assert.equal(events.length, 1);
});

test("a rejected event insert rolls the registration change back", async () => {
  const actor = await grant(owner);
  await assert.rejects(
    changeMode(
      database.db,
      actor.context,
      disable,
      { browserFamily: null, ipAddress: null, osFamily: null, requestId: "invalid" },
      budget(),
    ),
    AuthUnavailable,
  );
  const [saved] = await pool`select registration_mode from application_settings where id=1`;
  assert.equal(saved?.registration_mode, "open");
});
