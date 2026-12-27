import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "@playwright/test";
import { buildApi, buildApp } from "../../src/app.ts";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { requestBudget } from "../../src/db/request.ts";
import { signInRoutes } from "../../src/modules/auth/auth.routes.ts";
import { AuthUnavailable, createOtpService } from "../../src/modules/auth/auth.service.ts";
import { canonicalIp } from "../../src/modules/auth/auth-http.ts";
import { createDelivery, type Message } from "../../src/modules/auth/delivery.ts";
import { identityRoutes } from "../../src/modules/auth/identity.routes.ts";
import { createIdentityService } from "../../src/modules/auth/identity.service.ts";
import { accountKey } from "../../src/modules/auth/otp.ts";
import { createRegistrationService } from "../../src/modules/auth/registration.service.ts";
import { authEvents } from "../../src/modules/auth/security-events.ts";
import { createSessionService } from "../../src/modules/auth/session.service.ts";
import { readSessionCookie } from "../../src/modules/auth/session-cookie.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { assertAgentPrivate, syntheticAgent } from "./privacy-logs.ts";

const env = readEnv(testSettings());
const database = createDatabase(env);
const pool = database.db.$client;
const service = createOtpService(database.db, env);
const codes = "/api/v1/auth/sign-in-codes";
const sessions = "/api/v1/auth/sessions";
const headers = {
  "content-type": "application/json",
  origin: env.APP_URL,
  "user-agent": syntheticAgent,
};

const address = () => `${randomUUID()}@example.invalid`;

test.beforeAll(async () => {
  await database.initialize();
  test.skip(!(await hasDisposableDatabase(pool)), "Requires the isolated integration cluster");
});
test.afterAll(() => database.close());

function isolated(
  production = false,
  trusted = true,
  operations = service,
  sessionService = createSessionService(database.db),
) {
  const app = buildApp(env);
  const sent: Message[] = [];
  const delivery = createDelivery(
    async (message) => {
      sent.push(message);
      return "accepted";
    },
    () => {},
  );
  const events = authEvents(database.db, () => app.log.warn("Sign-in event unavailable"));
  app.register(signInRoutes, {
    delivery,
    env: production ? { APP_URL: env.APP_URL, NODE_ENV: "production" } : env,
    events,
    fromNext: () => trusted,
    registration: createRegistrationService(database.db, env.OTP_RATE_LIMIT_SECRET, assert.fail),
    service: operations,
    sessions: sessionService,
  });

  const post = (
    url: string,
    payload: object | string,
    override: Record<string, string | string[] | undefined> = {},
  ) => app.inject({ headers: { ...headers, ...override }, method: "POST", payload, url });
  return { app, delivery, post, sent };
}
test("interruption before cookie delivery discards only the committed session and never restores its predecessor", async () => {
  const email = address();
  const [user] = await pool<{ id: string }[]>`insert into users(email,email_verified,name)
    values(${email},true,'User') returning id`;
  assert(user);
  const proof = { authVersion: 0n, email, kind: "sign-in" as const, userId: user.id };
  const manager = createSessionService(database.db);

  const create = () => manager.signIn(proof, {}, requestBudget(new AbortController().signal, 0));
  const other = await create();
  const old = await create();
  assert(other && old);
  let attempts = 0;
  const { app, post } = isolated(
    false,
    true,
    { ...service, consume: async () => proof },
    {
      ...manager,
      async signIn(...args) {
        const result = await manager.signIn(...args);
        assert(result);
        return {
          ...result,
          async discard() {
            attempts++;
            if (attempts === 2) throw new Error("Synthetic cleanup failure");
            await result.discard();
          },
        };
      },
    },
  );
  app.addHook("preSerialization", async (_request, reply, payload) => {
    if (reply.statusCode === 200) throw new Error("Synthetic serialization failure");
    return payload;
  });

  const remaining = async () =>
    (await pool`select id from sessions where user_id=${user.id}`).map((row) => row.id);
  try {
    const signIn = () => post(sessions, { code: "000000", email, intent: "sign-in" });
    for (const result of [
      await signIn(),
      await post(
        "/api/v1/auth/reauthentications",
        { code: "000000", expectedSessionId: old.metadata.sessionId },
        { cookie: `taskimum.session_token=${old.token}` },
      ),
    ]) {
      assert.equal(result.statusCode, 500);
      assert(!result.headers["set-cookie"]);
    }
    assert.deepEqual(await remaining(), [other.metadata.sessionId]);
    const failed = await signIn();
    assert.equal(failed.statusCode, 500);
    assert(!failed.headers["set-cookie"]);
    assert.equal(attempts, 2);
    assert.equal((await remaining()).length, 2);
  } finally {
    await app.close();
  }
});
test("the application exposes explicit intent and excludes password and owner recovery routes", async () => {
  const app = buildApi(env, createDatabase(env));
  try {
    await app.ready();
    for (const url of [codes, sessions]) assert(app.hasRoute({ method: "POST", url }));
    for (const url of [
      "/api/v1/auth/register",
      "/api/v1/auth/owner-recovery",
      "/api/v1/auth/password",
    ]) {
      assert.equal((await app.inject({ method: "POST", url })).statusCode, 404);
    }
  } finally {
    await app.close();
  }
});

test("origin, media type, strict JSON and validation errors precede accounting", async () => {
  const { app, post, sent } = isolated();
  const email = address();
  try {
    for (const [status, response] of [
      [
        415,
        await app.inject({
          headers: { origin: env.APP_URL },
          method: "POST",
          payload: "{}",
          url: codes,
        }),
      ],
      [
        403,
        await app.inject({ method: "POST", payload: { email, intent: "sign-in" }, url: codes }),
      ],
      [403, await post(codes, { email, intent: "sign-in" }, { origin: "null" })],
      [
        403,
        await post(codes, { email, intent: "sign-in" }, { origin: [env.APP_URL, env.APP_URL] }),
      ],
      [403, await post(codes, { email, intent: "sign-in" }, { "sec-fetch-site": "same-site" })],
      [415, await post(codes, "{}", { "content-type": "text/plain" })],
      [415, await post(codes, "{}", { "content-type": "application/x-www-form-urlencoded" })],
      [400, await post(codes, "{")],
      [400, await post(codes, { email })],
      [400, await post(codes, { email, intent: "signup" })],
      [400, await post(sessions, { code: "000000", email })],
      [400, await post(`${codes}?x=1`, { email })],
      [
        400,
        await post(codes, {
          email,
          intent: "sign-in",
          name: "x",
          purpose: "registration",
          registrationMode: "open",
          userId: "x",
        }),
      ],
      [400, await post(sessions, { code: 123456, email, intent: "sign-in" })],
      [400, await post(sessions, { code: "123456", email, intent: "sign-in", timeZone: 123 })],
      [413, await post(codes, { email: "x".repeat(1_048_576) })],
    ] as const) {
      assert.equal(response.statusCode, status, response.body.slice(0, 120));
      assert.equal(response.headers["cache-control"], "no-store");
      assert(!response.body.includes(email));
    }
    assert.equal(sent.length, 0);
    assert.equal(
      (
        await pool`select 1 from otp_limits where identifier=${accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email)}`
      ).length,
      0,
    );
  } finally {
    await app.close();
  }
});
test("trusted hops reject ambiguous IPs and direct access, local requests ignore overrides", async () => {
  assert.equal(canonicalIp("::ffff:c000:201"), "192.0.2.1");
  assert.equal(canonicalIp("2001:0db8:0000::1"), "2001:db8::1");
  const key = "x-taskimum-client-ip";
  const email = address();
  for (const trusted of [true, false]) {
    const { app, post } = isolated(true, trusted);
    try {
      for (const ip of [
        "",
        "10.0.0.1:80",
        "fe80::1%1",
        "[::1]",
        "::1, ::1",
        ["::1", "::1"],
        ["::1", "::2"],
      ]) {
        const response = await post(
          codes,
          { email, intent: "sign-in" },
          { [key]: ip, "x-forwarded-for": "192.0.2.19" },
        );
        assert.equal(response.statusCode, 503);
      }
      assert.equal((await post(codes, { email, intent: "sign-in" })).statusCode, 503);
      assert.equal(
        (await post(codes, { email, intent: "sign-in" }, { [key]: "::ffff:192.0.2.25" }))
          .statusCode,
        trusted ? 202 : 503,
      );
    } finally {
      await app.close();
    }
  }
  const [row] =
    await pool`select cardinality(request_times) as requests from otp_limits where identifier=${accountKey(env.OTP_RATE_LIMIT_SECRET, "ip", "192.0.2.25")}`;
  assert.equal(row?.requests, 1);
});
const accountingSnapshot =
  async () => pool`select 'proof' as kind,id,xmin::text as revision from verifications
    union all select 'limit',id,xmin::text from otp_limits order by kind,id`;

test("missing trusted addresses prevent issuance and consumption before any accounting", async () => {
  const { app, post, sent } = isolated(true);
  const email = address();
  const payload = { email, intent: "sign-in" };
  const forged = { "x-forwarded-for": "192.0.2.90", "x-real-ip": "192.0.2.91" };
  const valid = { ...forged, "x-taskimum-client-ip": "2001:0db8::90" };
  try {
    await pool`insert into users(email,name,email_verified) values(${email},'Synthetic',true)`;
    const before = await accountingSnapshot();
    for (const source of [forged, { ...forged, "x-taskimum-client-ip": "invalid" }]) {
      assert.equal((await post(codes, payload, source)).statusCode, 503);
      await setImmediate();
      assert.equal(sent.length, 0);
      assert.deepEqual(await accountingSnapshot(), before);
    }
    assert.equal((await post(codes, payload, valid)).statusCode, 202);
    await setImmediate();
    const message = sent[0];
    assert(message && sent.length === 1);
    const issued = await accountingSnapshot();
    const confirm = { ...payload, code: message.code };
    for (const source of [forged, { ...forged, "x-taskimum-client-ip": "" }]) {
      assert.equal((await post(sessions, confirm, source)).statusCode, 503);
      assert.deepEqual(await accountingSnapshot(), issued);
    }
    const accepted = await post(sessions, confirm, valid);
    assert.equal(accepted.statusCode, 200);
    assertAgentPrivate(accepted.body);
    assertAgentPrivate(JSON.stringify(accepted.headers));
    const userId = accepted.json().user.id;
    const records =
      await pool`select 'session' as source,ip_address,browser_family,os_family,to_jsonb(s)::text as stored from sessions s where user_id=${userId}
      union all select 'event',ip_address,browser_family,os_family,to_jsonb(e)::text from security_events e where user_id=${userId}`;
    assert.deepEqual(records.map((row) => row.source).sort(), ["event", "session"]);
    for (const row of records) {
      assert(
        row.ip_address === "2001:db8::90" &&
          row.browser_family === "Edge" &&
          row.os_family === "Windows",
      );
      assertAgentPrivate(row.stored);
    }
  } finally {
    await app.close();
  }
});

test("registration, reauthentication, recovery and email change require an address before accounting", async () => {
  const manager = createSessionService(database.db);
  const { app, delivery, post, sent } = isolated(true, true, service, manager);
  app.register(identityRoutes, {
    delivery,
    env: { APP_URL: env.APP_URL, NODE_ENV: "production" },
    events: authEvents(database.db, () => {}),
    fromNext: () => true,
    service: createIdentityService(database.db, env),
    sessions: manager,
  });
  try {
    const email = address();
    const [user] =
      await pool`insert into users(email,name,email_verified) values(${email},'Synthetic',true) returning id`;
    assert(user);
    const grant = await manager.signIn(
      { authVersion: 0n, email, kind: "sign-in", userId: user.id },
      {},
      requestBudget(new AbortController().signal, 0),
    );
    assert(grant);
    const expected = { expectedSessionId: grant.metadata.sessionId };
    const replacementEmail = address();
    const change = { ...expected, replacementEmail };
    const recovery = { email, recoveryCode: "A".repeat(32), replacementEmail };
    const registration = { email: address(), intent: "register" };
    const code = "000000";
    const before = await accountingSnapshot();
    for (const [url, body] of [
      [codes, registration],
      [sessions, { ...registration, code, timeZone: "UTC" }],
      ["/api/v1/auth/account-recovery-codes", recovery],
      ["/api/v1/auth/account-recoveries", { ...recovery, code, confirmed: true }],
      ["/api/v1/auth/reauthentication-codes", expected],
      ["/api/v1/auth/reauthentications", { ...expected, code }],
      ["/api/v1/users/me/email-change/current-codes", change],
      ["/api/v1/users/me/email-change/replacement-codes", { ...change, currentCode: code }],
      ["/api/v1/users/me/email-change", { ...change, code, confirmed: true }],
    ] as const) {
      const source =
        "expectedSessionId" in body ? { cookie: `taskimum.session_token=${grant.token}` } : {};
      const response = await post(url, body, source);
      assert.equal(response.statusCode, 503, url);
      assert.deepEqual(await accountingSnapshot(), before, url);
    }
    await setImmediate();
    assert.equal(sent.length, 0);
  } finally {
    await app.close();
  }
});

test("missing and unfamiliar agents cannot change sign-in permissions or persist raw values", async () => {
  const email = address();
  const [user] =
    await pool`insert into users(email,name,email_verified) values(${email},'Synthetic',true) returning id`;
  assert(user);
  const proof = { authVersion: 0n, email, kind: "sign-in" as const, userId: user.id };
  const { app, post } = isolated(false, true, { ...service, consume: async () => proof });
  try {
    for (const agent of [undefined, "???", "SyntheticAgentMarker"]) {
      const result = await post(
        sessions,
        { code: "000000", email, intent: "sign-in" },
        { "user-agent": agent },
      );
      assert.equal(result.statusCode, 200);
      assert(result.json().user.id === user.id && result.json().user.owner === false);
    }
    const records =
      await pool`select browser_family,os_family from sessions where user_id=${user.id}
      union all select browser_family,os_family from security_events where user_id=${user.id}`;
    assert(
      records.length === 6 &&
        records.every((row) => row.browser_family === null && row.os_family === null),
    );
  } finally {
    await app.close();
  }
});

test("successful and failed requests exclude device and address headers from API logs", async () => {
  const script = fileURLToPath(new URL("./privacy-logs.ts", import.meta.url));
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [script], {
    timeout: 15000,
    windowsHide: true,
  }).catch(() => assert.fail("Could not capture disposable API logs"));
  const logs = (stdout + stderr).toLowerCase();
  assertAgentPrivate(logs);
  for (const marker of [
    "192.0.2.81",
    "192.0.2.82",
    "192.0.2.83",
    "192.0.2.84",
    "user-agent",
    "x-forwarded-for",
    "x-real-ip",
    "x-taskimum-client-ip",
    '"forwarded"',
  ]) {
    assert(!logs.includes(marker.toLowerCase()));
  }
  for (const status of [200, 400, 503]) {
    assert(
      logs
        .split("\n")
        .some(
          (line) =>
            line.includes("request completed") &&
            line.includes(`"route":"${sessions}"`) &&
            line.includes(`"statuscode":${status}`),
        ),
    );
  }
});

test("generic issuance, throttling, spent proof and sanitized sign-in events", async () => {
  const { app, post, sent } = isolated();
  const email = address();
  try {
    const [user] =
      await pool`insert into users(email,name,email_verified) values(${email},'Synthetic',true) returning id`;
    assert(user);
    const response = await post(
      codes,
      { email: `  ${email.toUpperCase()} `, intent: "sign-in" },
      { "content-type": "application/json; charset=utf-8", "x-taskimum-client-ip": "192.0.2.1" },
    );
    assert.equal(response.statusCode, 202);
    assert.deepEqual(response.json(), { resendAfterSeconds: 60, status: "accepted" });
    assert.equal(response.headers["cache-control"], "no-store");
    await setImmediate();
    const message = sent[0];
    assert(message && message.email === email);
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const blocked = await post(codes, { email, intent: "sign-in" });
      assert.equal(blocked.statusCode, 429);
      assert(Number(blocked.headers["retry-after"]) > 0);
      ids.push(blocked.json().requestId);
    }
    assert.equal(sent.length, 1);
    const wrong = message.code === "000000" ? "000001" : "000000";
    const incorrect = await post(sessions, { code: wrong, email, intent: "sign-in" });
    assert.equal(incorrect.statusCode, 400);
    ids.push(incorrect.json().requestId);
    const consumed = await post(sessions, {
      code: message.code,
      email,
      intent: "sign-in",
      timeZone: "UTC",
    });
    assert.equal(consumed.statusCode, 200);
    const cookie = consumed.headers["set-cookie"];
    assert(typeof cookie === "string");
    const token = readSessionCookie(env.APP_URL, cookie.split(";")[0]);
    assert(token);
    const rejected = await post(sessions, { code: message.code, email, intent: "sign-in" });
    assert.equal(rejected.statusCode, 400);
    assert.equal(rejected.json().code, "INVALID_VERIFICATION_CODE");
    assert.deepEqual(Object.keys(rejected.json()).sort(), [
      "code",
      "requestId",
      "status",
      "title",
      "type",
    ]);
    ids.push(rejected.json().requestId);
    const events =
      await pool`select * from security_events where request_id in ${pool(ids)} order by created_at`;
    for (const event of events) assertAgentPrivate(JSON.stringify(event));
    assert.deepEqual(
      events.map((e) => e.outcome),
      ["blocked", "failure", "failure"],
    );
    assert(
      events.every(
        (e) =>
          e.event_type === "sign_in" &&
          e.user_id === null &&
          e.metadata === null &&
          e.ip_address === "127.0.0.1" &&
          e.os_family === "Windows" &&
          e.browser_family === "Edge",
      ),
    );
    const own =
      await pool`select event_type,outcome,metadata from security_events where user_id=${user.id}`;
    assert(
      own.length === 1 &&
        own[0]?.event_type === "sign_in" &&
        own[0].outcome === "success" &&
        own[0].metadata === null,
    );
    const history = await createSessionService(database.db).activity(
      token.digest,
      30,
      requestBudget(new AbortController().signal, 0),
    );
    assert(history?.events.length === 1 && history.events[0]?.outcome === "success");
  } finally {
    await app.close();
  }
});
test("mixed capacity is reserved before issuance including uncertain commits", async () => {
  let calls = 0;
  const { app, post, sent } = isolated(false, true, {
    ...service,
    async issue(email) {
      calls++;
      if (calls === 1) throw new AuthUnavailable(true);
      if (calls % 2) return;
      return { code: "000001", email, kind: "sign-in", validUntil: performance.now() + 300_000 };
    },
  });
  try {
    const results = await Promise.all(
      Array.from({ length: 7 }, () => post(codes, { email: address(), intent: "sign-in" })),
    );
    assert.deepEqual(results.map((r) => r.statusCode).sort(), [202, 202, 202, 202, 503, 503, 503]);
    assert.equal(calls, 5);
    await setImmediate();
    assert.equal(sent.length, 2);
    assert.equal(new Set(results.filter((r) => r.statusCode === 202).map((r) => r.body)).size, 1);
  } finally {
    await app.close();
  }
});

test("a session appearing during entry prevents switching before OTP consumption", async () => {
  const { app, post, sent } = isolated(true);
  const header = { "x-taskimum-client-ip": "192.0.2.188" };
  const emails = [address(), address()];
  try {
    for (const email of emails) {
      await pool`insert into users(email,name,email_verified) values(${email},'User',true)`;
      assert.equal((await post(codes, { email, intent: "sign-in" }, header)).statusCode, 202);
    }
    await setImmediate();
    const [first, second] = sent;
    assert(first && second);

    const submit = (message: Message, cookie?: string) =>
      post(
        sessions,
        { code: message.code, email: message.email, intent: "sign-in" },
        cookie ? { ...header, cookie } : header,
      );
    const signedIn = await submit(first);
    assert.equal(signedIn.statusCode, 200);
    const issued = signedIn.headers["set-cookie"];
    assert(typeof issued === "string");
    const cookie = issued.split(";")[0];
    assert(cookie);
    const stale = await submit(second, cookie);
    assert.equal(stale.statusCode, 409);
    assert(!stale.headers["set-cookie"]);
    const blocked = await post(
      codes,
      { email: address(), intent: "register" },
      { ...header, cookie },
    );
    assert.equal(blocked.statusCode, 409);
    assert.equal((await submit(second)).statusCode, 200);
  } finally {
    await app.close();
  }
});

test("registration availability is a no-store boolean without account input", async () => {
  const { app } = isolated();
  const url = "/api/v1/auth/registration-availability";
  try {
    const response = await app.inject({ url });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.deepEqual(Object.keys(response.json()), ["registrationAvailable"]);
    assert.equal(typeof response.json().registrationAvailable, "boolean");
    assert.equal((await app.inject({ url: `${url}?email=ignored` })).statusCode, 400);
  } finally {
    await app.close();
  }
});

test("eligible and suppressed bursts share availability and public responses", async () => {
  const app = buildApp(env);
  let now = 0;
  let sends = 0;
  const delivery = createDelivery(
    async () => {
      sends++;
      return "failed";
    },
    () => {},
    () => now,
  );
  app.register(signInRoutes, {
    delivery,
    env: { APP_URL: env.APP_URL, NODE_ENV: "production" },
    events: authEvents(database.db, () => {}),
    fromNext: () => true,
    registration: createRegistrationService(database.db, env.OTP_RATE_LIMIT_SECRET, assert.fail),
    service,
    sessions: createSessionService(database.db),
  });
  const samples: Record<"eligible" | "suppressed", number[]> = { eligible: [], suppressed: [] };
  const [previous] =
    await pool`select registration_mode as mode from application_settings where id=1`;
  if (previous) await pool`update application_settings set registration_mode='disabled' where id=1`;
  try {
    const responses = new Set<string>();
    for (let burst = 0; burst < 8; burst++) {
      for (let n = 0; n < 6; n++) {
        const email = address();
        const eligible = (burst + n) % 2 === 0;
        if (eligible)
          await pool`insert into users(email,name,email_verified) values(${email},'Synthetic',true)`;
        const start = performance.now();
        const result = await app.inject({
          headers: { ...headers, "x-taskimum-client-ip": `192.0.2.${100 + burst}` },
          method: "POST",
          payload: { email, intent: "sign-in" },
          url: codes,
        });
        const elapsed = performance.now() - start;
        if (n === 5) {
          assert.equal(result.statusCode, 503);
          assert.equal(
            (
              await pool`select 1 from otp_limits where identifier=${accountKey(env.OTP_RATE_LIMIT_SECRET, "email", email)}`
            ).length,
            0,
          );
        } else {
          assert.equal(result.statusCode, 202);
          responses.add(result.body);
          samples[eligible ? "eligible" : "suppressed"].push(elapsed);
        }
      }
      await setImmediate();
      now += 20_000;
    }
    assert.equal(responses.size, 1);
    await setImmediate();
    assert.equal(sends, 20);
    for (const [kind, times] of Object.entries(samples)) {
      times.sort((a, b) => a - b);
      process.stdout.write(
        `HTTP ${kind} ms (median/p90/p95): ${[9, 17, 18].map((i) => times[i]?.toFixed(1)).join("/")}\n`,
      );
    }
  } finally {
    if (previous)
      await pool`update application_settings set registration_mode=${previous.mode} where id=1`;
    await app.close();
  }
});

test("reauthentication checks session continuity before accounting and replaces only the initiating session", async () => {
  const { app, post, sent } = isolated(true);
  const email = address();

  const budget = () => requestBudget(new AbortController().signal, 0);
  const service = createSessionService(database.db);
  const [user] = await pool<
    { id: string }[]
  >`insert into users(email,email_verified,name) values(${email},true,'User') returning id`;
  assert(user);
  const identity = { authVersion: 0n, email, kind: "sign-in" as const, userId: user.id };
  const first = await service.signIn(identity, {}, budget());
  const second = await service.signIn(identity, {}, budget());
  assert(first && second);

  const snapshot = async () =>
    pool`select last_login_at::text,updated_at::text from users where id=${user.id}`;
  const before = await snapshot();
  const token = readSessionCookie(env.APP_URL, `taskimum.session_token=${first.token}`);
  assert(token);
  const header = {
    cookie: `taskimum.session_token=${first.token}`,
    "x-taskimum-client-ip": "192.0.2.191",
  };
  const request = "/api/v1/auth/reauthentication-codes";
  const confirm = "/api/v1/auth/reauthentications";
  const expected = { expectedSessionId: first.metadata.sessionId };
  const stale = { expectedSessionId: second.metadata.sessionId };
  try {
    const bad = await post(request, stale, header);
    assert.equal(bad.statusCode, 409);
    assert.equal(bad.json().code, "SESSION_CHANGED");
    assert.equal((await post(request, { ...expected, email }, header)).statusCode, 400);
    const issued = await post(request, expected, header);
    assert.equal(issued.statusCode, 202);
    await setImmediate();
    const message = sent[0];
    assert(message?.kind === "sign-in" && message.email === email);
    assert.equal((await post(confirm, { ...stale, code: message.code }, header)).statusCode, 409);
    const wrong = message.code === "000000" ? "000001" : "000000";
    assert.equal((await post(confirm, { ...expected, code: wrong }, header)).statusCode, 400);
    assert(await service.current(token.digest, budget()));
    const result = await post(confirm, { ...expected, code: message.code }, header);
    assert.equal(result.statusCode, 200);
    const cookie = result.headers["set-cookie"];
    assert(
      typeof cookie === "string" &&
        !cookie.includes(first.token) &&
        !result.body.includes(first.token),
    );
    const next = readSessionCookie(env.APP_URL, cookie.split(";")[0]);
    assert(next && next.value !== first.token);
    assert(!(await service.current(token.digest, budget())));
    const current = await service.current(next.digest, budget());
    assert(
      current &&
        current.sessionId !== expected.expectedSessionId &&
        current.sessionId === result.json().sessionId,
    );
    assert.equal((await post(request, stale, header)).statusCode, 401);
    assert.deepEqual(await snapshot(), before);
    const rows = await pool`select id from sessions where user_id=${user.id}`;
    assert(rows.length === 2 && rows.some((row) => row.id === second.metadata.sessionId));
  } finally {
    await app.close();
  }
});
