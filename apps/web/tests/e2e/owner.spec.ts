import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { inboxCode } from "./registration";

authTest("owner sign-in verifies the email and skips regular recovery setup", async ({ page }) => {
  const address = "owner@example.test";
  await page.goto("/sign-in?next=https://example.invalid");
  await fillPrivate(page.getByRole("textbox", { name: "Email address" }), address);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor();
  await fillPrivate(
    page.getByRole("textbox", { name: "Verification code" }),
    await inboxCode(address),
  );
  await page.getByRole("button", { exact: true, name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Set up your account" }).waitFor();
  await page.getByRole("button", { exact: true, name: "Continue" }).click();
  await page.getByRole("heading", { name: "All projects" }).waitFor();
  await page.goto("/settings/security");
  await page.getByRole("heading", { name: "Active sessions" }).waitFor();
  await checkPrivate(
    async () => (await page.getByText("Recovery codes", { exact: true }).count()) === 0,
  );
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await page.waitForURL("**/sign-in");
});
