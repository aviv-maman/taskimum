import { expect } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { beginRegistration, inboxCode, register } from "./registration";

authTest(
  "registration returns to the authorized settings page after onboarding",
  async ({ page }) => {
    authTest.setTimeout(60000);
    let checked = false;
    await page.route(/\/onboarding(?:\?|$)/, async (route) => {
      if (!checked && route.request().method() === "POST") {
        const field = page.getByRole("textbox", { name: "Display name" });
        await expect(page.getByRole("button", { exact: true, name: "Continue" })).toBeDisabled();
        await checkPrivate(
          async () =>
            (await field.isDisabled()) &&
            (await field.inputValue()) === "Synthetic" &&
            !!route.request().postData()?.includes('"name":"Synthetic"'),
        );
        checked = true;
      }
      await route.continue();
    });
    await register(page, "/settings/profile");
    expect(checked).toBe(true);
    await expect(page).toHaveURL("/settings/profile");
    const name = page.getByRole("textbox", { name: "Display name" });
    await checkPrivate(async () => (await name.inputValue()) === "Synthetic");
    const avatar = page.getByTestId("profile-avatar");
    await expect(avatar).toHaveAttribute("aria-hidden", "true");
    for (const [value, initials] of [
      ["דנה לוי", "דל"],
      ["!Ada Li", "AL"],
      ["e\u0301mile Li", "E\u0301L"],
      ["👩\u200d💻 Li", "👩\u200d💻L"],
      ["ßeta Li", "SSL"],
    ] as const) {
      await name.fill(value);
      await expect
        .poll(() =>
          avatar.evaluate(
            (root, expected) =>
              Array.from(root.querySelectorAll("*")).some((el) =>
                getComputedStyle(el, "::before").content.includes(expected),
              ) &&
              root.tabIndex === -1 &&
              root.scrollWidth <= root.clientWidth,
            initials,
          ),
        )
        .toBe(true);
    }
    await name.clear();
    await expect(avatar.locator("svg")).toHaveCount(1);
    await name.fill("Draft");
    const exit = page.getByRole("button", { exact: true, name: "Sign out" });
    await exit.press("Enter");
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(exit).toBeFocused();
    await expect(name).toHaveValue("Draft");
    const prompts: string[] = [];
    page.once("dialog", (dialog) => {
      prompts.push(dialog.type());
      return dialog.dismiss();
    });
    await page.getByRole("link", { name: "Security and sessions" }).click();
    expect(prompts).toEqual(["confirm"]);
    await expect(name).toHaveValue("Draft");
    await authTest.step(
      "a failed sign-out leaves the draft protected for the same session",
      async () => {
        const draft = page.getByRole("textbox", { name: "Display name" });
        await draft.fill("Unsaved profile");
        await page.clock.install();
        await page.route(
          "/api/v1/sessions/current",
          (route) => route.fulfill({ json: { wait: 30 }, status: 503 }),
          { times: 1 },
        );
        await page.route("**/settings/profile", (route) => route.abort(), { times: 1 });
        await page.getByRole("button", { exact: true, name: "Sign out" }).click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { exact: true, name: "Sign out" })
          .click();
        const retry = page.getByRole("button", { name: "Try again" });
        await expect(retry).toBeFocused();
        await expect(draft).toBeHidden();
        await page.clock.fastForward(31000);
        await retry.press("Enter");
        await expect(
          page.getByText("We couldn't confirm that you were signed out. Please try again."),
        ).toBeVisible();
        const prompts: string[] = [];
        page.once("dialog", (dialog) => {
          prompts.push(dialog.type());
          return dialog.dismiss();
        });
        await page.getByRole("link", { name: "Taskimum" }).click();
        expect(prompts).toEqual(["confirm"]);
        await expect(draft).toHaveValue("Unsaved profile");
      },
    );
    await page.getByRole("button", { exact: true, name: "Save" }).click();
    await expect(page.getByText("Display name saved.")).toBeVisible();
    await page.getByRole("link", { name: "Taskimum" }).click();
    await expect(page.getByRole("heading", { name: "All projects" })).toBeVisible();
  },
);

authTest("resend availability is announced separately from validation errors", async ({ page }) => {
  authTest.setTimeout(60000);
  await page.clock.install();
  await beginRegistration(page);
  const field = page.getByRole("textbox", { name: "Verification code" });
  const submit = page.getByRole("button", { exact: true, name: "Create account" });
  await expect(field).toHaveAttribute("autocomplete", "one-time-code");
  await expect(field).toHaveJSProperty("inputMode", "numeric");
  await expect(field).toHaveJSProperty("required", true);
  await expect(field).toHaveJSProperty("maxLength", 6);
  await submit.click();
  await expect(field).toHaveAccessibleDescription("Enter the six-digit code.");
  await field.pressSequentially("0123456");
  await expect(field).toHaveValue("012345");
  await expect(field).not.toHaveAttribute("aria-invalid");
  await field.evaluate((input) => {
    if (input instanceof HTMLInputElement) input.setSelectionRange(2, 4);
  });
  await page.keyboard.insertText("98");
  await expect(field).toHaveValue("019845");
  await expect(field).toHaveJSProperty("selectionStart", 4);
  await field.selectText();
  await page.keyboard.insertText("0123456");
  await expect(field).toHaveValue("012345");
  await expect(field).toHaveJSProperty("selectionStart", 6);
  await fillPrivate(field, "12");
  await submit.click();
  const error = page.getByText("Enter the six-digit code.");
  await expect(error).toBeVisible();
  await page.clock.fastForward(61000);
  await expect(page.getByText("You can now request another code.")).toBeVisible();
  await expect(error).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription("Enter the six-digit code.");
  await fillPrivate(field, "012345");
  await expect(error).toHaveCount(0);
  await expect(field).not.toHaveAttribute("aria-invalid");
  await expect(field).toHaveAccessibleDescription("");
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
    await expect(field).toHaveCount(0);
    await page.clock.fastForward(61000);
    await expect(warning).toBeVisible();
    await expect(page.getByText("You can now request another code.")).toHaveCount(0);
  },
);
