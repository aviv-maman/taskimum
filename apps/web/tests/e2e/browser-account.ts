import { fork } from "node:child_process";
import { once } from "node:events";
import type { Page } from "@playwright/test";
import { z } from "zod";
import { checkPrivate } from "./auth-test";

// Prepare isolated sessions without consuming registration OTPs or changing the server clock.
export async function browserAccount(page: Page, older: boolean | "owner" = false, second?: Page) {
  const child = fork(
    "apps/api/tests/integration/browser-account.ts",
    [older === "owner" ? "owner" : older ? "older" : "current"],
    {
      env: { ...process.env, APP_URL: "http://test.taskimum.localhost:3100", NODE_ENV: "test" },
      execArgv: [],
      silent: true,
      timeout: 10000,
    },
  );
  const [data] = await once(child, "message", { signal: AbortSignal.timeout(10000) });
  const result = z
    .object({ current: z.string(), email: z.string(), older: z.string().optional() })
    .safeParse(data);
  if (!result.success) throw new Error("Expected disposable browser sessions");

  async function install(target: Page, value?: string) {
    await checkPrivate(async () => {
      if (!value) return false;
      await target.context().addCookies([
        {
          domain: "test.taskimum.localhost",
          httpOnly: true,
          name: "taskimum.session_token",
          path: "/",
          sameSite: "Lax",
          value,
        },
      ]);
      return true;
    });
  }

  await install(page, older === true ? result.data.older : result.data.current);
  if (second) await install(second, result.data.current);
  return result.data.email;
}
