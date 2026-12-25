import { Agent, request as httpRequest, type IncomingMessage } from "node:http";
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

test("shutdown drains active requests without waiting for keep-alive expiry", async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  let started = 0;
  const app = buildApp({ LOG_LEVEL: "silent" }, () => {
    started += 1;
    return started === 1 ? first.promise : second.promise;
  });
  let closed = false;
  app.addHook("onClose", async () => {
    closed = true;
  });
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  let closing: Promise<undefined> | undefined;
  try {
    const request = async () => {
      const response = await fetch(`${base}/health/ready`);
      return { body: await response.json(), status: response.status };
    };
    const responses = [request(), request()];
    await expect.poll(() => started).toBe(2);
    closing = app.close();
    await expect.poll(() => app.server.listening).toBe(false);

    const healthy = { body: { status: "ok" }, status: 200 };
    first.resolve();
    expect(await Promise.race(responses)).toEqual(healthy);
    expect(closed).toBe(false);
    second.resolve();
    expect(await Promise.all(responses)).toEqual([healthy, healthy]);
    await expect.poll(() => closed).toBe(true);
  } finally {
    first.resolve();
    second.resolve();
    app.server.closeAllConnections();
    await (closing ?? app.close());
  }
});

for (const timing of ["before", "after"]) {
  test(`shutdown starts ${timing} an early response while the request body is still arriving`, async () => {
    const respond = Promise.withResolvers<void>();
    const app = buildApp({ LOG_LEVEL: "silent" }, () => respond.promise);
    let incoming: IncomingMessage | undefined;
    app.server.once("request", (request) => {
      incoming = request;
    });
    const base = await app.listen({ host: "127.0.0.1", port: 0 });
    let closed = false;
    app.server.once("close", () => {
      closed = true;
    });
    let status: number | Error | undefined;
    // The default agent can retire the socket before the shutdown assertion fails.
    const agent = new Agent({ keepAlive: true, timeout: 30_000 });
    const client = httpRequest(
      `${base}/health/ready`,
      { agent, headers: { "content-length": 2 } },
      (res) => {
        res.once("end", () => {
          status = res.statusCode;
        });
        res.resume();
      },
    );
    client.once("error", (error) => {
      status = error;
    });
    let closing: Promise<undefined> | undefined;
    try {
      client.write("a");
      await expect.poll(() => incoming?.complete).toBe(false);
      if (timing === "before") {
        closing = app.close();
        await expect.poll(() => app.server.listening).toBe(false);
      }
      respond.resolve();
      await expect.poll(() => status).toBe(200);
      expect(incoming?.complete).toBe(false);
      closing ??= app.close();
      await expect.poll(() => app.server.listening).toBe(false);
      client.end("b");
      await expect.poll(() => incoming?.complete).toBe(true);
      await expect.poll(() => closed).toBe(true);
    } finally {
      respond.resolve();
      client.destroy();
      agent.destroy();
      app.server.closeAllConnections();
      await (closing ?? app.close());
    }
  });
}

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
