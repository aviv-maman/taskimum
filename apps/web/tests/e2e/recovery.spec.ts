import { randomUUID } from "node:crypto";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { inboxCode, register } from "./registration";

authTest(
  "recovery requires re-entry, replaces every code and returns to sign-in",
  async ({ page }) => {
    const { email, first } = await register(page);
    await page.getByRole("button", { exact: true, name: "Sign out" }).click();
    await page.getByRole("button", { name: "Recover your account" }).click();
    const replacement = `${randomUUID()}@example.invalid`;
    const saved = page.getByRole("textbox", { name: "Saved recovery code" });
    await fillPrivate(page.getByRole("textbox", { name: "Original email address" }), email);
    await fillPrivate(page.getByRole("textbox", { name: "New email address" }), replacement);
    await fillPrivate(saved, first);
    await page.getByRole("button", { name: "Send verification code" }).click();
    const field = page.getByRole("textbox", { name: "Code sent to your new email" });
    await field.waitFor();
    await checkPrivate(async () => (await saved.inputValue()) === "");
    await fillPrivate(saved, first);
    await fillPrivate(field, await inboxCode(replacement));
    await page.getByRole("button", { exact: true, name: "Confirm" }).click();
    await checkPrivate(async () => {
      const codes = await page.getByRole("textbox", { name: "Recovery codes" }).inputValue();
      return !codes.includes(first) && codes.split("\n").length === 10;
    });
    await page.getByRole("button", { name: "I've saved my recovery codes" }).click();
    await page.getByRole("heading", { exact: true, name: "Sign in" }).waitFor();
    await checkPrivate(
      async () => (await page.getByRole("button", { name: "Create an account" }).count()) === 0,
    );
  },
);
