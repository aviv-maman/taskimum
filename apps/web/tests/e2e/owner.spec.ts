import { expect, type Page } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { browserAccount } from "./browser-account";
import { inboxCode, latestMessage, waitForDeliverySlot } from "./registration";

async function checkOwnerWarning(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Change email address" }).click();
  const replacement = "replacement@example.invalid";
  await fillPrivate(
    page.getByRole("textbox", { name: "New email address" }),
    replacement.toUpperCase(),
  );
  // Stop before confirmation. Neither proof should send mail or change the owner fixture.
  await page.route(
    page.url(),
    (route) =>
      route.fulfill({
        body: `0:${JSON.stringify({ a: { data: { resendAfterSeconds: 60, status: "accepted" }, ok: true } })}\n`,
        contentType: "text/x-component",
      }),
    { times: 2 },
  );
  await page.getByRole("button", { name: "Send verification code" }).click();
  await fillPrivate(
    page.getByRole("textbox", { name: "Code sent to your current email" }),
    "123456",
  );
  await page.getByRole("button", { exact: true, name: "Verify" }).click();
  await page.getByRole("textbox", { name: "Code sent to your new email" }).waitFor();
  await checkPrivate(
    async () =>
      (await page.getByText(/Your email address will change to/).innerText()) ===
      `Your email address will change to ${replacement}. You will be signed out on all devices.`,
  );
  await page.getByRole("button", { name: "Cancel" }).click();
}

async function checkVersionCopy(page: Page): Promise<void> {
  const label = "Copy Application version";
  const copy = page.getByRole("button", { exact: true, name: label });
  const version = await page.getByText(/^\d+\.\d+\.\d+/).innerText();
  const clipboard = await page.evaluateHandle((expected) => {
    const first = Promise.withResolvers<void>();
    let writes = 0;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          writes++;
          if (text !== expected || writes === 2) throw new Error("Copy failed");
          if (writes === 1) await first.promise;
        },
      },
    });

    return { count: () => writes, finish: () => first.resolve() };
  }, version);
  await page.getByRole("link", { name: "Registration" }).press("Tab");
  await expect(copy).toBeFocused();
  await expect(page.getByRole("tooltip")).toHaveText(label);
  await page.keyboard.press("Enter");
  await expect(copy).toHaveAttribute("aria-busy", "true");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Space");
  expect(await clipboard.evaluate((mock) => mock.count())).toBe(1);
  await clipboard.evaluate((mock) => mock.finish());
  const success = page.getByRole("status").filter({ hasText: "Copied Application version." });
  await expect(success).toBeVisible();
  await expect(copy).toBeFocused();
  await expect(success).toHaveCount(0);
  await copy.click();
  const failure = page.getByRole("status").filter({ hasText: /Select the value/ });
  await expect(failure).toBeVisible();
  await copy.click();
  await expect(success).toBeVisible();
  await expect(failure).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await copy.click();
  await expect(failure).toBeVisible();
  await expect(success).toHaveCount(0);
  await clipboard.dispose();
}

async function checkCopyReplacement(page: Page): Promise<void> {
  await page.clock.install();
  await page.setViewportSize({ height: 640, width: 320 });
  await page.goto("/admin/about");
  const clipboard = await page.evaluateHandle(() => {
    document.documentElement.style.fontSize = "20px";
    const first = Promise.withResolvers<void>();
    const writes: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          writes.push(value);
          if (writes.length === 1) await first.promise;
          if (writes.length === 3) throw new Error("Copy failed");
        },
      },
    });

    return { finish: () => first.resolve(), writes };
  });

  // Saving appearance refreshes the current page. Supply synthetic build values on
  // each refresh so the same button receives new props without a test-only app route.
  const refresh = async (mode: string, frontend: string): Promise<void> => {
    await page.route(
      "**/admin/about",
      async (route) => {
        const response = await route.fetch();
        const body = (await response.text())
          .replace('"frontend":null', `"frontend":"${frontend}"`)
          .replace('"commit":null', '"commit":"0123456789ab"');
        await route.fulfill({ body, response });
      },
      { times: 1 },
    );
    await page.getByRole("radio", { exact: true, name: mode }).click();
    await expect(page.getByText(frontend, { exact: true })).toBeVisible();
  };

  await refresh("Light", "aaaaaaaaaaaa");
  await expect(page.getByText("0123456789ab")).toBeVisible();
  const copy = page.getByRole("button", { exact: true, name: "Copy Frontend commit" });
  const original = await copy.evaluateHandle((button) => button);
  const result = page.getByRole("status").filter({ hasText: /\S/ });
  await copy.click();
  await expect(copy).toHaveAttribute("aria-busy", "true");
  await refresh("Dark", "bbbbbbbbbbbb");
  await clipboard.evaluate((mock) => mock.finish());
  await page.evaluate(() => new Promise(requestAnimationFrame));
  // Sample immediately so a stale success cannot expire while the assertion retries.
  expect(await copy.getAttribute("aria-busy")).not.toBe("true");
  expect(await result.count()).toBe(0);
  await copy.click();
  await expect(result).toHaveText("Copied Frontend commit.");
  await refresh("System", "000000000000");
  expect(await copy.evaluate((button, previous) => button === previous, original)).toBe(true);
  expect(await result.count()).toBe(0);
  await copy.click();
  const failure = result.filter({ hasText: /Select the value/ });
  await expect(failure).toBeVisible();
  await page.clock.fastForward(2100);
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(failure).toBeVisible();
  await expect(page.getByText("0123456789ab")).toBeVisible();
  expect(await clipboard.evaluate((mock) => mock.writes)).toEqual([
    "aaaaaaaaaaaa",
    "bbbbbbbbbbbb",
    "000000000000",
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await original.dispose();
  await clipboard.dispose();
}

async function checkDraftIsolation(page: Page): Promise<void> {
  // Isolate the switch so the owner can still finish the original explicit save.
  const other = await page
    .context()
    .browser()
    ?.newPage({ baseURL: new URL(page.url()).origin });
  if (!other) throw new Error("Expected a separate browser page");
  try {
    await checkPrivate(async () => {
      const session = (await page.context().cookies()).find(
        (cookie) => cookie.name === "taskimum.session_token",
      );
      if (!session) return false;
      await other.context().addCookies([session]);
      return true;
    });
    await other.goto("/admin/registration");
    let submissions = 0;
    other.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/admin/registration")
        submissions++;
    });
    const selection = other.getByRole("radio", { name: "Disabled" });
    await selection.click();
    await expect(other.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await browserAccount(other);
    await other.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(other.getByRole("heading", { name: "All projects" })).toBeVisible();
    await expect(other.getByRole("link", { name: "Administration" })).toHaveCount(0);
    await expect(selection).toHaveCount(0);
    expect(submissions).toBe(0);
  } finally {
    await other.close();
  }
}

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
  await expect(page.getByRole("button", { name: /Copy .*commit/i })).toHaveCount(0);
  await authTest.step("copy the application version without overlapping writes", () =>
    checkVersionCopy(page),
  );
  await authTest.step("replacing a commit discards old writes and timers", async () => {
    const tab = await page.context().newPage();
    try {
      await checkCopyReplacement(tab);
    } finally {
      await tab.close();
    }
  });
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
  await checkOwnerWarning(page);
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
  await authTest.step("account replacement discards the unsaved registration draft", () =>
    checkDraftIsolation(page),
  );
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
