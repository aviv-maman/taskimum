import { expect } from "@playwright/test";
import { authTest, fillPrivate } from "./auth-test";
import { beginRegistration, inboxCode, register } from "./registration";

authTest(
  "registration returns to the authorized settings page after onboarding",
  async ({ page }) => {
    authTest.setTimeout(60000);
    await register(page, "/settings/profile");
    await expect(page).toHaveURL("/settings/profile");
  },
);

authTest("resend availability is announced separately from validation errors", async ({ page }) => {
  authTest.setTimeout(60000);
  await page.clock.install();
  await beginRegistration(page);
  const field = page.getByRole("textbox", { name: "Verification code" });
  const submit = page.getByRole("button", { exact: true, name: "Create account" });
  await fillPrivate(field, "12");
  await submit.click();
  const error = page.getByText("Enter the six-digit code.");
  await expect(error).toBeVisible();
  await page.clock.fastForward(61000);
  await expect(page.getByText("You can now request another code.")).toBeVisible();
  await expect(error).toBeVisible();
});

authTest(
  "interrupted registration cancels the countdown without erasing its warning",
  async ({ page }) => {
    authTest.setTimeout(60000);
    await page.clock.install();
    const email = await beginRegistration(page);
    const field = page.getByRole("textbox", { name: "Verification code" });
    const submit = page.getByRole("button", { exact: true, name: "Create account" });
    await fillPrivate(field, await inboxCode(email));
    await page.route("/sign-in", (route) => route.abort(), { times: 1 });
    await submit.click();
    const warning = page.getByText(
      "We couldn't confirm whether your account was created. Try signing in before registering again.",
    );
    await expect(warning).toBeVisible();
    await page.clock.fastForward(61000);
    await expect(warning).toBeVisible();
    await expect(page.getByText("You can now request another code.")).toHaveCount(0);
  },
);
