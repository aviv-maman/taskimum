import assert from "node:assert/strict";
import { buildApp, buildInfo } from "../../src/app.ts";
import { createOtpService } from "../../src/modules/auth/auth.service.ts";
import { registerAuthentication } from "../../src/modules/auth/index.ts";
import { hasDisposableDatabase } from "./disposable.ts";
import { recoveryFixture } from "./recovery-fixture.ts";

const version = "98473.621.54";
const model = "SyntheticTablet742";
const marker = "SyntheticAgentMarker";
export const syntheticAgent = `Windows NT (${model}) Edg/${version} ${marker}`;

export function assertAgentPrivate(text: string): void {
  const normalized = text.toLowerCase();
  assert(!normalized.includes(version), "Exposed browser version");
  assert(!normalized.includes(model.toLowerCase()), "Exposed device model");
  assert(!normalized.includes(marker.toLowerCase()), "Exposed agent marker");
}

// Keep the real logger on a private pipe, separate from Playwright's output.
if (import.meta.main) {
  const { budget, database, env, grant, pool } = recoveryFixture();
  const app = buildApp({ ...env, LOG_LEVEL: "info" });
  const headers = {
    forwarded: "for=192.0.2.81",
    origin: env.APP_URL,
    "user-agent": syntheticAgent,
    "x-forwarded-for": "192.0.2.82",
    "x-real-ip": "192.0.2.83",
  };
  try {
    await database.initialize();
    assert(await hasDisposableDatabase(pool));
    registerAuthentication(
      app,
      database.db,
      { ...env, NODE_ENV: "production" },
      () => true,
      buildInfo(env),
    );
    const { context } = await grant();
    const ip = "192.0.2.84";
    const trusted = { ...headers, "x-taskimum-client-ip": ip };
    const otp = await createOtpService(database.db, env).issue(
      context.email,
      "sign-in",
      ip,
      budget(),
    );
    assert(otp);
    const wrong = otp.code === "000000" ? "000001" : "000000";
    for (const [source, code, status] of [
      [headers, wrong, 503],
      [trusted, wrong, 400],
      [trusted, otp.code, 200],
    ] as const) {
      const response = await app.inject({
        headers: source,
        method: "POST",
        payload: { code, email: context.email, intent: "sign-in" },
        url: "/api/v1/auth/sessions",
      });
      assert(response.statusCode === status);
      assertAgentPrivate(response.body);
      assertAgentPrivate(JSON.stringify(response.headers));
      if (status === 200) {
        assert(response.headers["set-cookie"] && response.json().user.id === context.userId);
        assert(response.json().sessionId !== context.sessionId);
      }
    }
  } finally {
    await app.close();
    await database.close();
  }
}
