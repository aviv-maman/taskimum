import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { browserAccount } from "./browser-account";
import { inboxCode, waitForDeliverySlot } from "./registration";

const path = "/settings/security";
const current = "/api/v1/sessions/current";

async function replace(page: Page) {
  await page.getByRole("button", { name: "Replace codes" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Generate new codes" }).click();
}

async function prompt(page: Page, second?: Page) {
  const email = await browserAccount(page, true, second);
  await page.goto(path);
  await replace(page);
  await expect(page.getByRole("dialog")).toBeVisible();
  return email;
}

async function enterCode(page: Page, email: string) {
  const dialog = page.getByRole("dialog");
  await waitForDeliverySlot();
  await dialog.getByRole("button", { name: "Send code" }).click();
  const field = dialog.getByRole("textbox", { name: "Verification code" });
  await field.waitFor();
  await fillPrivate(field, await inboxCode(email));
  return dialog.getByRole("button", { exact: true, name: "Verify" });
}

authTest(
  "a replacement session requires a deliberate restart of the email change",
  async ({ page, context }) => {
    authTest.setTimeout(60000);
    const email = await browserAccount(page, true);
    await page.goto(path);
    await page.getByRole("button", { name: "Change email address" }).click();
    const address = page.getByRole("textbox", { name: "New email address" });
    await fillPrivate(address, `${randomUUID()}@example.invalid`);
    const original = (await context.cookies()).find(
      (cookie) => cookie.name === "taskimum.session_token",
    );
    const url = page.url();
    let posts = 0;
    page.on("request", (request) => {
      if (request.url() === url && request.method() === "POST") posts++;
    });
    const send = page.getByRole("button", { name: "Send verification code" });
    await send.click();
    const verify = await enterCode(page, email);
    await verify.click();
    // Session replacement remounts Security and discards the old email-change sequence.
    const change = page.getByRole("button", { name: "Change email address" });
    await expect(change).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(address).toHaveCount(0);
    expect(posts).toBe(3);
    await change.click();
    await checkPrivate(async () => {
      const replacement = (await context.cookies()).find(
        (cookie) => cookie.name === original?.name,
      );
      return (
        !!original &&
        !!replacement &&
        original.value !== replacement.value &&
        (await address.inputValue()) === ""
      );
    });
    await expect(send).toBeEnabled();
    await expect(
      page.getByRole("textbox", { name: "Code sent to your current email" }),
    ).toHaveCount(0);
    expect(posts).toBe(3);
    await send.click();
    await expect(address).toHaveAccessibleDescription("Enter a valid email address.");
    expect(posts).toBe(3);
  },
);

authTest(
  "onboarding stays on recovery codes after cancelling the renewed confirmation",
  async ({ page }) => {
    authTest.setTimeout(60000);
    const email = await browserAccount(page, "onboarding");
    await page.goto("/onboarding");
    const name = page.getByRole("textbox", { name: "Display name" });
    await expect(name).toBeEditable();
    await page.getByRole("button", { exact: true, name: "Continue" }).click();
    await replace(page);
    const verify = await enterCode(page, email);
    let posts = 0;
    const url = page.url();
    page.on("request", (request) => {
      if (request.url() === url && request.method() === "POST") posts++;
    });
    await verify.click();
    const confirmation = page.getByRole("alertdialog");
    const cancel = confirmation.getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await cancel.click();
    await expect(confirmation).toHaveCount(0);
    await expect(page.getByRole("button", { name: "I have my codes" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Replace codes" })).toBeEnabled();
    await expect(name).toHaveCount(0);
    await expect(page.locator("textarea")).toHaveCount(0);
    expect(posts).toBe(1);
  },
);

authTest(
  "a verified replacement returns to explicit recovery code confirmation",
  async ({ page }) => {
    authTest.setTimeout(60000);
    const email = await prompt(page);
    const verify = await enterCode(page, email);
    await verify.click();
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
    const codes = page.getByRole("textbox", { name: "Recovery codes" });
    await expect(page.locator("textarea")).toHaveCount(0);
    await confirmation.getByRole("button", { name: "Generate new codes" }).click();
    await checkPrivate(async () => {
      await codes.waitFor();
      return (await codes.inputValue()).split("\n").length === 10;
    });
  },
);

authTest(
  "a newer recovery set in another session invalidates the original confirmation",
  async ({ page, browser, baseURL }) => {
    authTest.setTimeout(60000);
    const other = await browser.newPage({ baseURL: baseURL ?? "" });
    try {
      const email = await prompt(page, other);
      const verify = await enterCode(page, email);
      await other.goto(path);
      await replace(other);
      await checkPrivate(async () => {
        await other.getByRole("textbox", { name: "Recovery codes" }).waitFor();
        return true;
      });
      await verify.click();
      await expect(page.getByText(/Your recovery codes have changed/)).toBeVisible();
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(page.getByRole("textbox", { name: "Recovery codes" })).toHaveCount(0);
    } finally {
      await other.close();
    }
  },
);

for (const cancelled of [true, false]) {
  authTest(
    cancelled
      ? "cancelling pending verification still reconciles a delivered cookie after response loss"
      : "losing the replacement cookie after verification requires signing in again",
    async ({ page }) => {
      authTest.setTimeout(60000);
      const email = await prompt(page);
      const verify = await enterCode(page, email);
      const context = page.context();
      const original = (await context.cookies()).find(
        (cookie) => cookie.name === "taskimum.session_token",
      );
      if (!original) throw new Error("Missing test session");
      const pending = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      let reads = 0;
      await page.route(current, async (route) => {
        reads++;
        await route.continue();
      });
      await page.route(
        path,
        async (route) => {
          const response = await route.fetch();
          await checkPrivate(
            async () => response.status() === 200 && !!response.headers()["set-cookie"],
          );
          // The server committed. Model losing the response either after or before cookie delivery.
          await checkPrivate(async () => {
            const replacement = (await context.cookies()).find(
              (cookie) => cookie.name === original.name,
            );
            if (!replacement || replacement.value === original.value) return false;
            if (!cancelled) await context.addCookies([original]);
            return true;
          });
          pending.resolve();
          await release.promise;
          await route.abort();
        },
        { times: 1 },
      );
      const navigation = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
      await verify.click();
      try {
        await pending.promise;
        await checkPrivate(() =>
          page.getByRole("dialog").getByRole("textbox", { name: "Verification code" }).isDisabled(),
        );
        await expect(verify).toBeDisabled();
        if (cancelled)
          await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
      } finally {
        release.resolve();
      }
      await navigation;
      expect(reads).toBe(1);
      if (cancelled)
        await expect(page.getByRole("button", { name: "Replace codes" })).toBeVisible();
      else await expect(page).toHaveURL(/\/sign-in/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
    },
  );
}

authTest(
  "an outage closes the verification dialog and retry never reopens it",
  async ({ page }) => {
    authTest.setTimeout(60000);
    await prompt(page);
    await page.clock.install();
    await page.route(current, (route) => route.fulfill({ json: { wait: 30 }, status: 503 }), {
      times: 1,
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const retry = page.getByRole("button", { name: "Try again" });
    await expect(retry).toBeFocused();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await page.clock.fastForward(31000);
    await retry.press("Enter");
    await expect(page.getByRole("button", { name: "Replace codes" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  },
);
