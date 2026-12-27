import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { buildApp, buildInfo } from "../../src/app.ts";
import { securityActivity } from "../../src/modules/auth/auth.schemas.ts";
import { createOtpService } from "../../src/modules/auth/auth.service.ts";
import { registerAuthentication } from "../../src/modules/auth/index.ts";
import { sendProblem } from "../../src/plugins/errors.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const { budget, database, env, grant, pool, prepareRecovery } = recoveryFixture();
const otp = createOtpService(database.db, env);
const app = buildApp(env);
const request = "/api/v1/auth/reauthentication-codes";
const confirm = "/api/v1/auth/reauthentications";
const ordinary = "/api/v1/auth/sign-in-codes";
const earlyIp = "192.0.2.216";

// Simulate a request-level limit before the route can authenticate the cookie.
app.addHook("onRequest", async (req, reply) => {
  if (req.headers["x-taskimum-client-ip"] === earlyIp) return sendProblem(reply, 429);
});
registerAuthentication(
  app,
  database.db,
  { ...env, NODE_ENV: "production" },
  () => true,
  buildInfo(env),
);
test.beforeAll(prepareRecovery);
test.afterAll(async () => {
  await app.close();
  await database.close();
});

async function attempt(url: string, payload: object, ip: string, status: number, cookie?: string) {
  const response = await app.inject({
    headers: { origin: env.APP_URL, "x-taskimum-client-ip": ip, ...(cookie ? { cookie } : {}) },
    method: "POST",
    payload,
    url,
  });
  assert.equal(response.statusCode, status);
  if (status === 429 && ip !== earlyIp) assert(Number(response.headers["retry-after"]) > 0);
  const id = response.json().requestId;
  assert(typeof id === "string");
  const rows =
    await pool`select event_type, outcome, user_id from security_events where request_id=${id}`;
  return rows.map((row) => [row.event_type, row.outcome, row.user_id]);
}

async function activity(cookie: string) {
  const result = await app.inject({ headers: { cookie }, url: "/api/v1/users/me/security-events" });
  assert.equal(result.statusCode, 200);
  return securityActivity
    .parse(result.json())
    .events.map((event) => [event.eventType, event.outcome, event.ipAddress]);
}

test("an incorrect reauthentication code appears only in the initiating account's activity", async () => {
  const actor = await grant();
  const other = await grant();
  const ip = "192.0.2.211";
  const message = await otp.issue(actor.context.email, actor.context, ip, budget());
  assert(message);
  const code = message.code === "000000" ? "000001" : "000000";
  const body = { ...actor.form, code };
  const event = await attempt(confirm, body, ip, 400, actor.headers.cookie);
  assert.deepEqual(event, [["sign_in", "failure", actor.context.userId]]);
  assert.deepEqual(await activity(actor.headers.cookie), [["sign_in", "failure", ip]]);
  assert.deepEqual(await activity(other.headers.cookie), []);
});

test("blocked resends and ordinary sign-ins share one IP window in either order", async () => {
  const actor = await grant();
  const other = await grant();
  const first = "192.0.2.212";
  const second = "192.0.2.213";
  const body = { email: actor.context.email, intent: "sign-in" };
  assert(await otp.issue(actor.context.email, actor.context, first, budget()));
  assert.deepEqual(await attempt(request, actor.form, first, 429, actor.headers.cookie), [
    ["sign_in", "blocked", actor.context.userId],
  ]);
  assert.deepEqual(await attempt(ordinary, body, first, 429), []);
  assert.deepEqual(await attempt(ordinary, body, second, 429), [["sign_in", "blocked", null]]);
  assert.deepEqual(await attempt(request, actor.form, second, 429, actor.headers.cookie), []);
  assert.deepEqual(await activity(actor.headers.cookie), [["sign_in", "blocked", first]]);
  assert.deepEqual(await activity(other.headers.cookie), []);
});

test("concurrent confirmation and resend limits retain each request's own actor", async () => {
  const actor = await grant();
  const other = await grant();
  const ip = "192.0.2.214";
  const otherIp = "192.0.2.217";
  const code = "000000";
  // Exhaust the verification budget without generating events through HTTP.
  for (let i = 0; i < 10; i++) {
    assert.equal(await otp.consume(actor.context.email, actor.context, code, budget()), null);
  }
  assert(await otp.issue(other.context.email, other.context, otherIp, budget()));
  const [confirmation, resend] = await Promise.all([
    attempt(confirm, { ...actor.form, code }, ip, 429, actor.headers.cookie),
    attempt(request, other.form, otherIp, 429, other.headers.cookie),
  ]);
  assert.deepEqual(confirmation, [["sign_in", "blocked", actor.context.userId]]);
  assert.deepEqual(resend, [["sign_in", "blocked", other.context.userId]]);
  assert.deepEqual(await activity(actor.headers.cookie), [["sign_in", "blocked", ip]]);
  assert.deepEqual(await activity(other.headers.cookie), [["sign_in", "blocked", otherIp]]);
});

test("missing or mismatched sessions and early limits never identify an actor", async () => {
  const actor = await grant();
  const other = await grant();
  const ip = "192.0.2.215";
  assert.deepEqual(await attempt(request, actor.form, ip, 401), []);
  assert.deepEqual(await attempt(request, actor.form, ip, 409, other.headers.cookie), []);
  assert.deepEqual(await attempt(request, actor.form, earlyIp, 429, actor.headers.cookie), [
    ["sign_in", "blocked", null],
  ]);
  assert.deepEqual(await activity(actor.headers.cookie), []);
  assert.deepEqual(await activity(other.headers.cookie), []);
});
