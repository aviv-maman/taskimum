import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { test } from "@playwright/test";
import { buildApp } from "../../src/app.ts";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { canonicalIp, signInRoutes } from "../../src/modules/auth/auth.routes.ts";
import { AuthUnavailable, createOtpService } from "../../src/modules/auth/auth.service.ts";
import { createDelivery, type Message } from "../../src/modules/auth/delivery.ts";
import { accountKey } from "../../src/modules/auth/otp.ts";
import { signInEvents } from "../../src/modules/auth/security-events.ts";
import { hasDisposableDatabase } from "./disposable.ts";

const env = readEnv(testSettings());
const database = createDatabase(env);
const pool = database.db.$client;
const service = createOtpService(database.db, env);
const codes = "/api/v1/auth/sign-in-codes";
const sessions = "/api/v1/auth/sessions";
const headers = {
  "content-type": "application/json",
  origin: env.APP_URL,
  "user-agent": "Windows NT Chrome/9 Edg/8",
};
const address = () => `${randomUUID()}@example.invalid`;

test.beforeAll(async () => {
  await database.initialize();
  test.skip(!(await hasDisposableDatabase(pool)), "Requires the isolated integration cluster");
});
test.afterAll(() => database.close());

function isolated(production = false, trusted = true, operations = service) {
  const app = buildApp(env);
  const sent: Message[] = [];
  const delivery = createDelivery(
    async (message) => {
      sent.push(message);
      return "accepted";
    },
    () => {},
  );
  const events = signInEvents(database.db, () => app.log.warn("Sign-in event unavailable"));
  app.register(signInRoutes, {
    delivery,
    env: production ? { APP_URL: env.APP_URL, NODE_ENV: "production" } : env,
    events,
    fromNext: () => trusted,
    service: operations,
  });
  const post = (
    url: string,
    payload: object | string,
    override: Record<string, string | string[]> = {},
  ) => app.inject({ headers: { ...headers, ...override }, method: "POST", payload, url });
  return { app, post, sent };
}
test("ordinary builds omit all authentication routes", async () => {
  const app = buildApp(env);
  try {
    for (const url of [codes, sessions, "/api/v1/auth/register", "/api/v1/auth/password"]) {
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
      [403, await app.inject({ method: "POST", payload: { email }, url: codes })],
      [403, await post(codes, { email }, { origin: "null" })],
      [403, await post(codes, { email }, { origin: [env.APP_URL, env.APP_URL] })],
      [403, await post(codes, { email }, { "sec-fetch-site": "same-site" })],
      [415, await post(codes, "{}", { "content-type": "text/plain" })],
      [415, await post(codes, "{}", { "content-type": "application/x-www-form-urlencoded" })],
      [400, await post(codes, "{")],
      [400, await post(`${codes}?x=1`, { email })],
      [
        400,
        await post(codes, {
          email,
          name: "x",
          purpose: "registration",
          registrationMode: "open",
          userId: "x",
        }),
      ],
      [400, await post(sessions, { code: 123456, email })],
      [400, await post(sessions, { code: "123456", email, timeZone: 123 })],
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
          { email },
          { [key]: ip, "x-forwarded-for": "192.0.2.19" },
        );
        assert.equal(response.statusCode, 503);
      }
      assert.equal((await post(codes, { email })).statusCode, 503);
      assert.equal(
        (await post(codes, { email }, { [key]: "::ffff:192.0.2.25" })).statusCode,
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
test("generic issuance, throttling, spent proof and sanitized sign-in events", async () => {
  const { app, post, sent } = isolated();
  const email = address();
  try {
    await pool`insert into users(email,name) values(${email},'Synthetic')`;
    const response = await post(
      codes,
      { email: `  ${email.toUpperCase()} ` },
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
      const blocked = await post(codes, { email });
      assert.equal(blocked.statusCode, 429);
      assert(Number(blocked.headers["retry-after"]) > 0);
      ids.push(blocked.json().requestId);
    }
    assert.equal(sent.length, 1);
    const consumed = await post(sessions, { code: message.code, email, timeZone: "UTC" });
    assert.equal(consumed.statusCode, 503);
    assert(!consumed.headers["set-cookie"]);
    const rejected = await post(sessions, { code: message.code, email });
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
    assert.deepEqual(
      events.map((e) => e.outcome),
      ["blocked", "failure"],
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
      return { code: "000001", email, validUntil: performance.now() + 300_000 };
    },
  });
  try {
    const results = await Promise.all(
      Array.from({ length: 7 }, () => post(codes, { email: address() })),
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
    events: signInEvents(database.db, () => {}),
    fromNext: () => true,
    service,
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
        if (eligible) await pool`insert into users(email,name) values(${email},'Synthetic')`;
        const start = performance.now();
        const result = await app.inject({
          headers: { ...headers, "x-taskimum-client-ip": `192.0.2.${100 + burst}` },
          method: "POST",
          payload: { email },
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
