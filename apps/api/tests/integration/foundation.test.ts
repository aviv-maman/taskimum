import { expect, test } from "@playwright/test";
import spec from "../../openapi.json" with { type: "json" };
import { buildApp } from "../../src/app.ts";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";

test("readiness follows test database availability while liveness stays healthy", async () => {
  const env = readEnv(testSettings());
  const database = createDatabase(env);
  let available = true;
  const app = buildApp(env, async (signal) => {
    if (!available) throw new Error("simulated database outage");
    await database.check(signal);
  });
  try {
    await database.initialize();
    for (const state of [true, false, true]) {
      available = state;
      const live = await app.inject("/health/live");
      expect(live.statusCode).toBe(200);
      expect(live.json()).toEqual({ status: "ok" });
      const ready = await app.inject("/health/ready");
      expect(ready.headers["cache-control"]).toBe("no-store");
      expect(ready.statusCode).toBe(state ? 200 : 503);
      if (state) {
        expect(ready.json()).toEqual({ status: "ok" });
      } else {
        expect(ready.headers["content-type"]).toContain("application/problem+json");
        expect(ready.json()).toEqual({
          code: "SERVICE_UNAVAILABLE",
          requestId: expect.any(String),
          status: 503,
          title: "Service Unavailable",
          type: "about:blank",
        });
      }
    }
  } finally {
    await app.close();
    await database.close();
  }
});

test("the version contract preserves commit case and permits an absent commit", async () => {
  const response = spec.paths["/version"].get.responses[200];
  const variants = response.content["application/json"].schema.properties.commit.anyOf;
  const pattern = variants.find((schema) => schema.type === "string")?.pattern;
  if (!pattern) throw new Error("Missing commit pattern");
  expect(variants).toContainEqual({ type: "null" });
  for (const prefix of ["ABCD", "abcd", "aB09", ""]) {
    const sha = prefix.repeat(10);
    const app = buildApp({ GIT_COMMIT_SHA: sha || undefined, LOG_LEVEL: "silent" });
    try {
      const result = await app.inject("/version");
      expect(result.statusCode).toBe(200);
      expect(result.json()).toEqual({
        commit: sha.slice(0, 12) || null,
        version: spec.info.version,
      });
      if (sha) expect(result.json().commit).toMatch(new RegExp(pattern));
    } finally {
      await app.close();
    }
  }
});

test("unknown query fields produce a safe validation problem", async () => {
  const app = buildApp({ LOG_LEVEL: "silent" });
  try {
    const result = await app.inject("/health/live?unexpected=private-example");
    expect(result.statusCode).toBe(400);
    expect(result.headers["content-type"]).toContain("application/problem+json");
    expect(result.json()).toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(result.body).not.toContain("private-example");
  } finally {
    await app.close();
  }
});
