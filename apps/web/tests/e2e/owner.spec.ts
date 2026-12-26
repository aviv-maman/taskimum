import { expect } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { browserAccount } from "./browser-account";
import { inboxCode, latestMessage, waitForDeliverySlot } from "./registration";

authTest("owner sign-in verifies the email and skips regular recovery setup", async ({ page }) => {
  authTest.setTimeout(60000);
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
  await page.getByRole("link", { name: "Administration" }).click();
  await page.waitForURL("**/admin/about");
  await expect(page.getByRole("button", { name: "Copy Application version" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Copy .*commit/i })).toHaveCount(0);
  await page.getByRole("link", { name: "Registration" }).click();
  const disabled = page.getByRole("radio", { name: "Disabled" });
  const save = page.getByRole("button", { name: "Save changes" });
  await disabled.press("Space");
  await expect(disabled).toBeChecked();
  const warning = page.waitForEvent("dialog");
  const leave = page.getByRole("link", { name: "About" }).click();
  await (await warning).dismiss();
  await leave;
  await expect(disabled).toBeChecked();
  const tab = await page.context().newPage();
  await tab.goto("/admin/registration");
  await tab.getByRole("radio", { name: "Disabled" }).click();
  const offline = await page.context().newPage();
  await offline.goto("/admin/registration");
  await offline.getByRole("radio", { name: "Disabled" }).click();
  await save.click();
  await expect(page.getByText("Registration settings saved.")).toBeVisible();
  try {
    await tab.getByRole("button", { name: "Save changes" }).click();
    await expect(tab.getByText(/The saved mode is Disabled/)).toBeVisible();
    await expect(tab.getByRole("radio", { name: "Disabled" })).toBeChecked();
    await tab.getByRole("button", { name: "Cancel" }).click();
    await authTest.step(
      "Cancel after a 409 and failed read cannot restore an outdated mode",
      async () => {
        // Let the stale save reach Fastify, then fail only the follow-up read action.
        let actions = 0;
        await offline.route("**/admin/registration", async (route) => {
          if (route.request().method() !== "POST") return route.continue();
          actions++;
          if (actions === 2) return route.fulfill({ body: "Unavailable", status: 503 });
          return route.continue();
        });
        const submit = offline.getByRole("button", { name: "Save changes" });
        const reload = offline.getByText(/Reload before saving again/);
        await submit.click();
        await expect(reload).toBeVisible();
        await expect(offline.getByRole("radio", { name: "Disabled" })).toBeChecked();
        await expect(submit).toBeDisabled();
        await offline.getByRole("button", { name: "Cancel" }).click();
        await expect(reload).toBeVisible();
        await expect(offline.getByRole("radio", { name: "Open" })).not.toBeChecked();
        await expect(offline.getByRole("radio", { name: "Disabled" })).not.toBeChecked();
        await expect(submit).toBeDisabled();
        expect(actions).toBe(2);
        await offline.reload();
        await expect(offline.getByRole("radio", { name: "Disabled" })).toBeChecked();
        await expect(reload).toHaveCount(0);
        await offline.getByRole("radio", { name: "Open" }).click();
        await expect(submit).toBeEnabled();
        await offline.getByRole("button", { name: "Cancel" }).click();
      },
    );
  } finally {
    // Other browser journeys share this disposable installation.
    await page.getByRole("radio", { name: "Open" }).click();
    await save.click();
    await expect(page.getByText("Registration settings saved.")).toBeVisible();
    await expect(save).toBeDisabled();
    await Promise.all([tab.close(), offline.close()]);
  }
  await page.goto("/settings/security");
  await page.getByRole("heading", { name: "Active sessions" }).waitFor();
  await expect(page.getByText("Current session")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent security activity" })).toBeVisible();
  await expect(page.getByText(/Showing up to 10/)).toBeVisible();
  await expect(page.getByText(/Registration settings change/)).toHaveCount(2);
  await expect(page.locator("time")).toHaveCount(5);
  await checkPrivate(
    async () => (await page.getByText("Recovery codes", { exact: true }).count()) === 0,
  );
  await browserAccount(page, "owner");
  await page.goto("/admin/registration");
  await disabled.click();
  await save.click();
  const proof = page.getByRole("dialog");
  await expect(proof).toBeVisible();
  await waitForDeliverySlot();
  const previous = await latestMessage(address);
  await proof.getByRole("button", { name: "Send code" }).click();
  await fillPrivate(
    proof.getByRole("textbox", { name: "Verification code" }),
    await inboxCode(address, previous),
  );
  await proof.getByRole("button", { exact: true, name: "Verify" }).click();
  await expect(page.getByText(/Identity confirmed. Review your selection/)).toBeVisible();
  await expect(disabled).toBeChecked();
  const observer = await page.context().newPage();
  await observer.goto("/admin/registration");
  await expect(observer.getByRole("radio", { name: "Open" })).toBeChecked();
  await observer.close();
  await save.click();
  await expect(page.getByText("Registration settings saved.")).toBeVisible();
  await page.getByRole("radio", { name: "Open" }).click();
  await save.click();
  await expect(page.getByText("Registration settings saved.")).toBeVisible();
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  const promptAll = page.getByRole("alertdialog");
  await expect(promptAll.getByRole("button", { name: "Cancel" })).toBeFocused();
  await promptAll.getByRole("button", { name: "Sign out everywhere" }).press("Enter");
  await expect(promptAll).toBeHidden();
  await page.waitForURL("**/sign-in");
});
