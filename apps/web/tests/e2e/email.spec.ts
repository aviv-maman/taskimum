import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { inboxCode, register } from "./registration";

authTest("change email uses separate proofs and displays replacement codes", async ({ page }) => {
  authTest.setTimeout(95000);
  const { email, first } = await register(page);
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Change email address" }).click();
  const replacement = `${randomUUID()}@example.invalid`;
  await fillPrivate(page.getByRole("textbox", { name: "New email address" }), replacement);
  await delay(61000);
  await page.getByRole("button", { name: "Send verification code" }).click();
  const current = page.getByRole("textbox", { name: "Code sent to your current email" });
  await current.waitFor();
  await fillPrivate(current, "12");
  await page.getByRole("button", { exact: true, name: "Verify" }).click();
  await expect(current).toHaveAccessibleDescription("Enter the six-digit code.");
  await fillPrivate(current, await inboxCode(email));
  await expect(current).not.toHaveAttribute("aria-invalid");
  await page.getByRole("button", { exact: true, name: "Verify" }).click();
  const next = page.getByRole("textbox", { name: "Code sent to your new email" });
  await next.waitFor();
  await fillPrivate(next, await inboxCode(replacement));
  await page.getByRole("button", { exact: true, name: "Confirm" }).click();
  await page.getByRole("button", { name: "I've saved my codes" }).waitFor({ timeout: 5000 });
  await checkPrivate(async () => {
    const codes = await page.getByRole("textbox", { name: "Recovery codes" }).inputValue();
    return !codes.includes(first) && codes.split("\n").length === 10;
  });
  await page.reload();
  await checkPrivate(
    async () => (await page.getByRole("textbox", { name: "Recovery codes" }).count()) === 0,
  );
});
