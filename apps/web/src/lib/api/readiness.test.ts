import { registerHooks } from "node:module";
import { test as base, expect } from "@playwright/test";

// getWebEnv caches the first origin. Keep that cache in a worker specific to this file.
const test = base.extend<object, { apiOrigin: string }>({
  apiOrigin: ["http://127.0.0.1:8100", { scope: "worker" }],
});

test("API readiness recovers after an outage and keeps invalid responses private", async ({
  apiOrigin,
}) => {
  // Playwright runs outside Next.js. Select the server export only for the server-only marker.
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (name !== "server-only") return next(name, context);
      return next(name, { ...context, conditions: [...context.conditions, "react-server"] });
    },
  });
  const { checkApiReadiness } = await import("./readiness").finally(() => hooks.deregister());
  const signal = new AbortController().signal;

  function probe(response: Response) {
    globalThis.fetch = async (url, options) => {
      expect(String(url)).toBe(`${apiOrigin}/health/ready`);
      expect(options?.cache).toBe("no-store");
      expect(options?.redirect).toBe("error");
      expect(options?.signal).toBe(signal);
      return response;
    };

    return checkApiReadiness(signal);
  }

  async function expectFailure(response: Response, message: RegExp) {
    const result = probe(response);
    await expect(result).rejects.toThrow(message);
    await expect(result).rejects.not.toHaveProperty("cause");
  }

  const originalEnv = process.env;
  const originalFetch = globalThis.fetch;
  try {
    process.env = {
      ...originalEnv,
      API_BASE_URL: apiOrigin,
      APP_URL: "https://test.taskimum.localhost",
    };
    const healthy = { status: "ok" };
    await expect(probe(Response.json(healthy))).resolves.toEqual(healthy);
    const outage = new Response("private details", { status: 503 });
    await expectFailure(outage, /^API readiness returned HTTP 503$/);
    expect(outage.bodyUsed).toBe(true);
    await expect(probe(Response.json(healthy))).resolves.toEqual(healthy);

    for (const invalid of [
      new Response("private details"),
      Response.json({ status: "private" }),
      Response.json({ ...healthy, privateDetails: "sensitive" }),
    ]) {
      await expectFailure(invalid, /^Unexpected API readiness response$/);
    }
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
});
