import { expect, type Page } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { browserAccount, staleRepairCode } from "./browser-account";

const path = "/settings/security";

async function openRepair(page: Page) {
  await browserAccount(page, "repair");
  await page.goto(path);
  await expect(page.getByText(/Your recovery codes are unavailable/)).toBeVisible();
  const replace = page.getByRole("button", { name: "Replace codes" });
  // Keyboard activation gives the dialog a focused trigger to restore on every engine.
  await replace.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("permanently invalidate any remaining recovery codes");
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === path) posts++;
  });

  return {
    confirm: dialog.getByRole("button", { name: "Generate new codes" }),
    dialog,
    posts: () => posts,
    replace,
  };
}

authTest("repair can be cancelled and displays confirmed codes only once", async ({ page }) => {
  const { confirm, dialog, posts, replace } = await openRepair(page);
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(replace).toBeFocused();
  expect(posts()).toBe(0);
  await replace.click();
  await confirm.click();
  await checkPrivate(async () => {
    const codes = await page.getByRole("textbox", { name: "Recovery codes" }).inputValue();
    return new Set(codes.split("\n")).size === 10;
  });
  await page.getByRole("button", { name: "I've saved my codes" }).click();
  await expect(replace).toBeVisible();
  await page.reload();
  await expect(replace).toBeVisible();
  await expect(page.locator("textarea")).toHaveCount(0);
  await expect(page.getByText(/Your recovery codes are unavailable/)).toHaveCount(0);
  expect(posts()).toBe(1);
});

authTest("repair requires a new confirmation after the session rotates", async ({ page }) => {
  const code = await staleRepairCode(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Replace codes" }).click();
  await page.getByRole("button", { name: "Generate new codes" }).click();
  const prompt = page.getByRole("dialog");
  await expect(prompt).toBeVisible();
  // Only simulate the send acknowledgement. The fixture has already issued the OTP.
  const accepted = { data: { resendAfterSeconds: 60, status: "accepted" }, ok: true };
  await page.route(
    path,
    (route) =>
      route.fulfill({
        body: `0:${JSON.stringify({ a: accepted })}\n`,
        contentType: "text/x-component",
      }),
    { times: 1 },
  );
  await prompt.getByRole("button", { name: "Send code" }).click();
  await fillPrivate(prompt.getByRole("textbox", { name: "Verification code" }), code);
  const verify = prompt.getByRole("button", { exact: true, name: "Verify" });
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === path) posts++;
  });
  await verify.click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText("permanently invalidate any remaining recovery codes");
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(page.locator("textarea")).toHaveCount(0);
  expect(posts).toBe(1);
  await confirmation.getByRole("button", { name: "Generate new codes" }).click();
  await checkPrivate(async () => {
    const codes = await page.getByRole("textbox", { name: "Recovery codes" }).inputValue();
    return new Set(codes.split("\n")).size === 10;
  });
  expect(posts).toBe(2);
});

authTest("a repair dialog cannot authorize a different account", async ({ page }) => {
  const { confirm, posts } = await openRepair(page);
  // Replace only the browser credential while the original confirmation stays open.
  await browserAccount(page, "repair");
  await confirm.click();
  await expect(page.getByText("Your session has changed. Please start again.")).toBeVisible();
  await expect(page.locator("textarea")).toHaveCount(0);
  await page.getByRole("button", { name: "Check session" }).click();
  await expect(page.getByText(/Your recovery codes are unavailable/)).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(posts()).toBe(1);
});

for (const committed of [false, true]) {
  authTest(
    `repair interruption ${committed ? "after" : "before"} commit requires a status check without replay`,
    async ({ page }) => {
      const { confirm, posts, replace } = await openRepair(page);
      await page.route(
        path,
        async (route) => {
          if (committed) {
            const response = await route.fetch();
            await checkPrivate(async () => response.ok());
            await response.dispose();
          }
          await route.abort();
        },
        { times: 1 },
      );
      await confirm.click();
      await expect(
        page.getByText(/couldn't confirm whether your recovery codes were replaced/),
      ).toBeVisible();
      await expect(page.locator("textarea")).toHaveCount(0);
      await expect(replace).toHaveCount(0);
      await page.getByRole("button", { name: "Check session" }).click();
      await expect(replace).toBeVisible();
      await expect(page.getByText(/Your recovery codes are unavailable/)).toHaveCount(
        committed ? 0 : 1,
      );
      await expect(page.locator("textarea")).toHaveCount(0);
      expect(posts()).toBe(1);
    },
  );
}
