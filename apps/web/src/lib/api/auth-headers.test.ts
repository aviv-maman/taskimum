import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { NextRequest } from "next/server.js";
import { test } from "@playwright/test";
import { readWebEnv } from "#env-schema";

test("Next.js validates the browser origin and constructs only trusted forwarding headers", async () => {
  const hooks = registerHooks({
    resolve(name, context, next) {
      return name === "server-only"
        ? next(name, { ...context, conditions: [...context.conditions, "react-server"] })
        : next(name, context);
    },
  });
  const { authenticationHeaders } = await import("./auth-headers").finally(() =>
    hooks.deregister(),
  );
  const origin = "https://test.taskimum.localhost";
  const settings = { API_BASE_URL: "http://127.0.0.1:8100", APP_URL: origin };
  const prod = readWebEnv({ ...settings, NODE_ENV: "production" });
  const incoming = new NextRequest(origin, {
    headers: {
      cookie: "untrusted",
      origin,
      "x-forwarded-for": "192.0.2.9",
      "x-real-ip": "192.0.2.9",
    },
  }).headers;
  const key = "x-taskimum-client-ip";
  for (const mode of ["development", "test"] as const) {
    const result = authenticationHeaders(incoming, readWebEnv({ ...settings, NODE_ENV: mode }));
    assert.equal(result.headers?.get(key), "127.0.0.1");
  }
  assert.equal(authenticationHeaders(incoming, prod).status, 503);
  for (const value of ["::1%3", "192.0.2.9:443", "a", "[::1]", "::1, ::1"]) {
    incoming.set(key, value);
    assert.equal(authenticationHeaders(incoming, prod).status, 503);
  }
  incoming.set(key, "2001:db8::2");
  const forwarded = authenticationHeaders(incoming, prod);
  assert.deepEqual(Object.fromEntries(forwarded.headers ?? []), {
    "content-type": "application/json",
    origin,
    [key]: "2001:db8::2",
  });
  incoming.append(key, "2001:db8::2");
  assert.equal(authenticationHeaders(incoming, prod).status, 503);
  incoming.append("origin", origin);
  assert.equal(authenticationHeaders(incoming, prod).status, 403);
  incoming.set("origin", origin);
  incoming.set("sec-fetch-site", "same-site");
  assert.equal(authenticationHeaders(incoming, prod).status, 403);
});
