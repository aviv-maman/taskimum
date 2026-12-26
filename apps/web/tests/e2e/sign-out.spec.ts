import { fork } from "node:child_process";
import { once } from "node:events";
import { expect } from "@playwright/test";
import { authTest, checkPrivate } from "./auth-test";
import { browserAccount } from "./browser-account";

authTest(
  "a confirmed deletion failure warns that the server session is still active",
  async ({ page }) => {
    authTest.setTimeout(60000);
    await browserAccount(page);
    await page.goto("/settings/security");
    await authTest.step(
      "code replacement closes immediately and cannot replay after an interruption",
      async () => {
        const replace = page.getByRole("button", { name: "Replace codes" });
        const dialog = page.getByRole("alertdialog");
        await replace.press("Enter");
        await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
        const pending = Promise.withResolvers<void>();
        let attempts = 0;
        await page.route("**/settings/security", async (route) => {
          if (route.request().method() !== "POST") return route.continue();
          attempts++;
          await pending.promise;
          await route.abort();
        });
        await dialog.getByRole("button", { name: "Generate new codes" }).press("Enter");
        try {
          await expect(dialog).toBeHidden();
          await expect(replace).toHaveAttribute("aria-busy", "true");
          await expect(replace).toBeFocused();
          await page.keyboard.press("Enter");
        } finally {
          pending.resolve();
        }
        await expect(page.getByRole("button", { name: "Check session" })).toBeVisible();
        await expect(replace).toHaveCount(0);
        expect(attempts).toBe(1);
        await page.unroute("**/settings/security");
      },
    );
    const id = await page.evaluate(async () => {
      const reply = await fetch("/api/v1/sessions/current", {
        headers: { "x-taskimum-action": "reconcile" },
      });
      return (await reply.json()).sessionId;
    });
    const lock = fork("apps/api/tests/integration/hold-session.ts", {
      env: { ...process.env, NODE_ENV: "test" },
      execArgv: [],
      silent: true,
      timeout: 20000,
    });
    const closed = once(lock, "exit");
    try {
      const ready = once(lock, "message", { signal: AbortSignal.timeout(5000) });
      lock.send(id);
      await ready;
      await page.getByRole("button", { exact: true, name: "Sign out" }).click();
      await page
        .getByText(
          "You have been signed out on this device, but your server session is still active.",
        )
        .waitFor({ timeout: 10000 });
      await checkPrivate(
        async () => !(await page.context().cookies()).some((c) => c.name.endsWith("session_token")),
      );
    } finally {
      if (lock.connected) lock.disconnect();
      await closed;
    }
  },
);

authTest(
  "interrupted sign-out keeps the warning until a deliberate attempt with missing credentials",
  async ({ page }) => {
    authTest.setTimeout(60000);
    await browserAccount(page);
    await page.goto("/");
    await page.route(
      "/",
      (route) => (route.request().method() === "POST" ? route.abort() : route.continue()),
      { times: 1 },
    );
    const signOut = page.getByRole("button", { exact: true, name: "Sign out" });
    await signOut.click();
    await expect(
      page.getByText("We couldn't confirm that you were signed out. Please try again."),
    ).toBeVisible();
    await page.context().clearCookies();
    await signOut.click();
    await expect(
      page.getByText(
        "You have been signed out on this device. We could not confirm that your server session was ended.",
      ),
    ).toBeVisible();
  },
);
