import { expect } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { inboxCode } from "./registration";

authTest("owner sign-in verifies the email and skips regular recovery setup", async ({ page }) => {
  const address = "owner@example.test";
  await page.goto("/sign-in?next=https://example.invalid");
  await fillPrivate(page.getByRole("textbox", { name: "Email address" }), address);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor();
  const field = page.getByRole("textbox", { name: "Verification code" });
  const code = await inboxCode(address);
  await fillPrivate(
    field,
    code.replace(/^./, (digit) => (digit === "0" ? "1" : "0")),
  );
  await page.getByRole("button", { exact: true, name: "Sign in" }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription("This code is invalid or has expired.");
  await fillPrivate(field, code);
  await expect(field).toHaveAccessibleDescription("");
  await page.getByRole("button", { exact: true, name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Set up your account" }).waitFor();
  const name = page.getByRole("textbox", { name: "Display name" });
  await name.fill("Owner draft");
  const prompt = page.waitForEvent("dialog");
  const navigation = page.getByRole("link", { name: "Taskimum" }).press("Enter");
  const dialog = await prompt;
  await dialog.dismiss();
  await navigation;
  expect(dialog.type()).toBe("confirm");
  await expect(name).toHaveValue("Owner draft");
  await page.getByRole("button", { exact: true, name: "Continue" }).click();
  await page.getByRole("heading", { name: "All projects" }).waitFor();
  await page.goto("/settings/security");
  await page.getByRole("heading", { name: "Active sessions" }).waitFor();
  await expect(page.getByText("Current session")).toBeVisible();
  await expect(page.locator("time")).toHaveCount(2);
  await checkPrivate(
    async () => (await page.getByText("Recovery codes", { exact: true }).count()) === 0,
  );
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  const promptAll = page.getByRole("alertdialog");
  await expect(promptAll.getByRole("button", { name: "Cancel" })).toBeFocused();
  await promptAll.getByRole("button", { name: "Sign out everywhere" }).press("Enter");
  await expect(promptAll).toBeHidden();
  await page.waitForURL("**/sign-in");
});
