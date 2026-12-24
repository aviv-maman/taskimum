import assert from "node:assert/strict";
import { once } from "node:events";
import { setImmediate } from "node:timers/promises";
import { buildApp } from "../../src/app.ts";
import { readEnv } from "../../src/config/env.ts";

// Injection misses the IncomingMessage close event after a real HTTP upload.
const app = buildApp(
  readEnv({
    APP_URL: "http://test.taskimum.localhost:3100",
    DATABASE_URL: "postgresql://taskimum_test_app:placeholder@127.0.0.1/taskimum_test",
    NODE_ENV: "test",
  }),
);
assert("handlerTimeout" in app.initialConfig);
assert.equal(app.initialConfig.handlerTimeout, 45_000);
const guard = AbortSignal.timeout(5_000);
const json = { body: "{}", headers: { "content-type": "application/json" } };

const signals: AbortSignal[] = [];
app.post("/slow", { handlerTimeout: 100 }, async ({ signal }) => {
  signals.push(signal);
  if (!signal.aborted) await once(signal, "abort", { signal: guard });
  return "late result";
});

const uploaded = Promise.withResolvers<AbortSignal>();
app.patch("/disconnect", async ({ signal }) => {
  // Allow request close to run before simulating a real client disconnect.
  await setImmediate();
  uploaded.resolve(signal);
  if (!signal.aborted) await once(signal, "abort", { signal: guard });
});

const client = new AbortController();
try {
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  for (const payload of [{}, json]) {
    const response = await fetch(`${base}/slow`, { ...payload, method: "POST", signal: guard });
    assert.equal(
      response.status,
      503,
      `Expected a timeout on POST ${payload === json ? "with JSON" : "without a body"}`,
    );
    assert.partialDeepStrictEqual(await response.json(), { code: "SERVICE_UNAVAILABLE" });
    assert.equal(signals.pop()?.reason?.code, "FST_ERR_HANDLER_TIMEOUT");
  }

  const pending = fetch(`${base}/disconnect`, {
    ...json,
    method: "PATCH",
    signal: AbortSignal.any([client.signal, guard]),
  });
  const signal = await Promise.race([
    uploaded.promise,
    pending.then(() => assert.fail("PATCH finished before the client disconnected")),
  ]);
  assert.equal(signal.aborted, false, "Reading JSON cancelled a connected client");
  const disconnected = once(signal, "abort", { signal: guard });
  client.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await disconnected;
  assert.equal(signal.reason.name, "AbortError");
} finally {
  client.abort();
  await app.close();
}
