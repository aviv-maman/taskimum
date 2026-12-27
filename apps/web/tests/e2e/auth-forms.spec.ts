import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { browserAccount } from "./browser-account";

// Return only the Server Action result. These cases need deterministic delays and
// independent deadlines without consuming the shared inbox or IP request budget.
const accepted = { data: { resendAfterSeconds: 60, status: "accepted" }, ok: true };
const limited = (wait: number) => ({ code: "RATE_LIMIT_EXCEEDED", ok: false, status: 429, wait });

function respond(route: Route, result: unknown) {
  return route.fulfill({
    body: `0:${JSON.stringify({ a: result })}\n`,
    contentType: "text/x-component",
  });
}

async function correctOtp(page: Page, field: Locator, value: string) {
  await fillPrivate(field, "12");
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription("Enter the six-digit code.");
  await fillPrivate(field, value);
  await expect(field).not.toHaveAttribute("aria-invalid");
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
}

async function rejectOtp(page: Page, field: Locator, retained = "") {
  const invalid = { code: "INVALID_VERIFICATION_CODE", ok: false, status: 400, wait: 0 };
  await page.route(page.url(), (route) => respond(route, invalid), { times: 1 });
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription("This code is invalid or has expired.");
  await checkPrivate(async () => (await field.inputValue()) === retained);
  await fillPrivate(field, "012345");
  await expect(field).not.toHaveAttribute("aria-invalid");
  await expect(field).toHaveAccessibleDescription("");
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
}

async function holdSubmission(page: Page, submit: Locator, fields: Locator[], result?: unknown) {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route(
    page.url(),
    async (route) => {
      started.resolve();
      await release.promise;
      if (result) await respond(route, result);
      else await route.abort();
    },
    { times: 1 },
  );
  await submit.click();
  try {
    await started.promise;
    await expect(submit).toBeDisabled();
    for (const field of fields) await checkPrivate(() => field.isDisabled());
    await submit.evaluate((button) => button.closest("form")?.requestSubmit());
  } finally {
    release.resolve();
  }
}

for (const registering of [false, true]) {
  const intent = registering ? "registration" : "sign-in";
  authTest(`interrupted ${intent} requires an explicit session check`, async ({ page }) => {
    await page.clock.install();
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Create an account" }).click();
    if (!registering)
      await page.getByRole("button", { name: "Sign in to an existing account" }).click();
    const address = page.getByRole("textbox", { name: "Email address" });
    await fillPrivate(address, `${randomUUID()}@example.invalid`);
    let submissions = 0;
    let checks = 0;
    let requests = 0;
    const origin = new URL(page.url()).origin;
    page.on("request", (request) => {
      if (new URL(request.url()).origin !== origin) return;
      requests++;
      if (request.method() === "POST") submissions++;
      if (request.isNavigationRequest() && request.url().endsWith("/sign-in?existing=1")) checks++;
    });
    await holdSubmission(
      page,
      page.getByRole("button", {
        name: registering ? "Send verification code" : "Send sign-in code",
      }),
      [
        address,
        page.getByRole("button", {
          name: registering ? "Sign in to an existing account" : "Recover your account",
        }),
      ],
      accepted,
    );
    const region = await page
      .getByRole("status")
      .filter({ hasText: /eligible/ })
      .evaluateHandle((node) => node);
    const otp = page.getByRole("textbox", { name: "Verification code" });
    await correctOtp(page, otp, "123456");
    await rejectOtp(page, otp);
    await holdSubmission(
      page,
      page.getByRole("button", {
        exact: true,
        name: registering ? "Create account" : "Sign in",
      }),
      [otp, page.getByRole("button", { name: /Resend in/ })],
    );
    const heading = page.getByRole("heading", { name: "Verification interrupted" });
    await expect(heading).toBeFocused();
    const warning = page.getByRole("status").filter({
      hasText: registering
        ? /confirm whether your account was created/
        : /confirm whether you signed in/,
    });
    await expect(warning).toHaveCount(1);
    expect(await warning.evaluate((node, before) => node === before, region)).toBe(true);
    await region.dispose();
    await expect(page.locator("form")).toHaveCount(0);
    await expect(otp).toHaveCount(0);
    const beforeEnter = requests;
    await page.keyboard.press("Enter");
    await page.clock.fastForward(61000);
    await expect(warning).toBeVisible();
    await expect(page.getByText("You can now request another code.")).toHaveCount(0);
    expect(requests).toBe(beforeEnter);
    expect([submissions, checks]).toEqual([3, 0]);
    await page.keyboard.press("Tab");
    const check = page.getByRole("button", { name: "Check session" });
    await expect(check).toBeFocused();
    await page.keyboard.press(registering ? "Space" : "Enter");
    await page.waitForURL("**/sign-in?existing=1");
    expect([submissions, checks]).toEqual([3, 1]);
  });
}

authTest("recovery distinguishes lost issuance from uncertain confirmation", async ({ page }) => {
  await page.clock.install();
  await page.goto("/sign-in?recovery=1");
  const original = `${randomUUID()}@example.invalid`;
  const replacement = `${randomUUID()}@example.invalid`;
  const from = page.getByRole("textbox", { name: "Original email address" });
  const to = page.getByRole("textbox", { name: "New email address" });
  const saved = page.getByRole("textbox", { name: "Saved recovery code" });
  const send = page.getByRole("button", { name: "Send verification code" });
  const secret = randomUUID().replaceAll("-", "");
  const posts: boolean[] = [];
  const url = page.url();
  page.on("request", (req) => {
    if (req.method() !== "POST" || req.url() !== url) return;
    const body = req.postData() ?? "";
    posts.push(body.includes(original) && body.includes(replacement));
  });
  await expect(from).toBeEditable();
  await fillPrivate(from, original.toUpperCase());
  await fillPrivate(to, "invalid");
  await send.click();
  await expect(to).toHaveAccessibleDescription("Enter a valid email address.");
  await fillPrivate(to, replacement.toUpperCase());
  await expect(to).not.toHaveAttribute("aria-invalid");
  await fillPrivate(saved, secret);
  const failure = page.getByText(/unable to process your request/);
  await holdSubmission(page, send, [from, to, saved], { ok: false, status: 400 });
  await expect(failure).toBeVisible();
  await expect(send).toBeEnabled();
  await checkPrivate(async () => (await saved.inputValue()) === "");
  await fillPrivate(saved, secret);
  await holdSubmission(page, send, [from, to, saved, page.getByRole("button", { name: "Cancel" })]);
  await expect(failure).toBeVisible();
  await checkPrivate(
    async () =>
      (await saved.inputValue()) === "" &&
      (await from.inputValue()) === original.toUpperCase() &&
      (await to.inputValue()) === replacement.toUpperCase(),
  );
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  await fillPrivate(saved, secret);
  await page.clock.fastForward(61000);
  expect(posts).toEqual([true, true]);
  await holdSubmission(page, send, [from, to, saved], accepted);
  const otp = page.getByRole("textbox", { name: "Code sent to your new email" });
  await otp.waitFor();
  await checkPrivate(
    async () =>
      (await saved.inputValue()) === "" &&
      (await otp.inputValue()) === "" &&
      (await page.getByText(/will be recovered using/).innerText()).includes(replacement),
  );
  await fillPrivate(otp, "123456");
  const confirm = page.getByRole("button", { exact: true, name: "Confirm" });
  await confirm.click();
  await expect(saved).toHaveAttribute("aria-invalid", "true");
  await fillPrivate(saved, secret);
  await page.clock.fastForward(61000);
  await holdSubmission(
    page,
    page.getByRole("button", { name: "Resend code" }),
    [otp, saved],
    accepted,
  );
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  await checkPrivate(
    async () => (await saved.inputValue()) === "" && (await otp.inputValue()) === "",
  );
  await fillPrivate(saved, secret);
  await correctOtp(page, otp, "123456");
  await holdSubmission(page, confirm, [otp, saved]);
  await expect(
    page.getByRole("status").filter({ hasText: /confirm whether your email address/ }),
  ).toBeVisible();
  await expect(page.locator("form")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Return to recovery" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in to an existing account" })).toBeVisible();
  expect(posts).toEqual([true, true, true, true, true]);
});

authTest(
  "editing the recovery OTP preserves the verification deadline after HTTP 429",
  async ({ page }) => {
    const start = new Date("2026-01-01T00:00:00Z");
    await page.clock.install({ time: start });
    await page.goto("/sign-in?recovery=1");
    const original = page.getByRole("textbox", { name: "Original email address" });
    const replacement = page.getByRole("textbox", { name: "New email address" });
    const saved = page.getByRole("textbox", { name: "Saved recovery code" });
    const secret = randomUUID().replaceAll("-", "");
    await expect(original).toBeEditable();
    await fillPrivate(original, `${randomUUID()}@example.invalid`);
    await fillPrivate(replacement, `${randomUUID()}@example.invalid`);
    await fillPrivate(saved, secret);
    await page.clock.pauseAt(new Date(start.getTime() + 60000));
    let posts = 0;
    await page.route(page.url(), (route) => respond(route, ++posts === 1 ? accepted : limited(90)));
    await page.getByRole("button", { name: "Send verification code" }).click();
    const otp = page.getByRole("textbox", { name: "Code sent to your new email" });
    const confirm = page.getByRole("button", { exact: true, name: "Confirm" });
    await otp.waitFor();
    await fillPrivate(saved, secret);
    await fillPrivate(otp, "123456");
    await confirm.click();
    const warning = page.getByText(/Too many attempts/);
    await expect(warning).toBeVisible();
    await checkPrivate(
      async () => (await saved.inputValue()) === "" && (await otp.inputValue()) === "",
    );

    // Edit partway through the restriction so restarting its timer would also fail this test.
    await page.clock.fastForward(30000);
    await fillPrivate(saved, secret);
    await fillPrivate(otp, "1");
    await otp.press("Enter");
    await fillPrivate(otp, "654321");
    await otp.press("Enter");
    await expect(warning).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.clock.fastForward(30000);
    await expect(page.getByRole("button", { name: "Resend code" })).toBeEnabled();
    await page.clock.fastForward(29999);
    await expect(confirm).toBeDisabled();
    await expect(warning).toBeVisible();
    await page.clock.fastForward(1);
    await expect(confirm).toBeEnabled();
    await expect(warning).toHaveCount(0);
    expect(posts).toBe(2);
  },
);

for (const failure of ["HTTP 429", "HTTP 503", "response loss"] as const) {
  authTest(
    `email change requires a fresh current code after ${failure} during handoff`,
    async ({ page }) => {
      const start = new Date("2026-01-01T00:00:00Z");
      await page.clock.install({ time: start });
      await browserAccount(page);
      await page.goto("/settings/security");
      await page.getByRole("button", { name: "Change email address" }).click();
      const replacement = `${randomUUID()}@example.invalid`;
      await fillPrivate(
        page.getByRole("textbox", { name: "New email address" }),
        replacement.toUpperCase(),
      );
      await page.clock.pauseAt(new Date(start.getTime() + 60000));
      const requests: boolean[] = [];
      const proofs = [undefined, "123456", undefined, "654321"];
      await page.route("/settings/security", async (route) => {
        const request = route.request();
        if (request.method() !== "POST") return route.continue();
        const body = request.postData() ?? "";
        const proof = proofs[requests.length];
        requests.push(
          body.includes(replacement) &&
            (proof
              ? body.includes(`"currentCode":"${proof}"`)
              : !body.includes("currentCode") && !body.includes("resend")),
        );
        if (requests.length === 2) {
          if (failure === "response loss") return route.abort();
          if (failure === "HTTP 503") return respond(route, { ok: false, status: 503 });
          return respond(route, limited(90));
        }
        return respond(route, accepted);
      });
      await page.getByRole("button", { name: "Send verification code" }).click();
      const current = page.getByRole("textbox", { name: "Code sent to your current email" });
      const verify = page.getByRole("button", { exact: true, name: "Verify" });
      await fillPrivate(current, "123456");
      await verify.click();
      const restart = page
        .getByRole("status")
        .filter({ hasText: /Request a new code for your current email address/ });
      await expect(restart).toBeVisible();
      await expect(current).toHaveCount(0);
      await expect(verify).toHaveCount(0);
      await page.keyboard.press("Enter");
      await page.clock.fastForward(59999);
      await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
      expect(requests).toEqual([true, true]);
      await page.clock.runFor(1);
      await page.getByRole("button", { name: "Resend code" }).click();
      await current.waitFor();
      await checkPrivate(async () => (await current.inputValue()) === "");
      await fillPrivate(current, "654321");
      if (failure === "HTTP 429") {
        await page.clock.fastForward(29999);
        await expect(verify).toBeDisabled();
        await current.press("Enter");
        await page.clock.runFor(1);
      }
      await expect(verify).toBeEnabled();
      expect(requests).toEqual([true, true, true]);
      await verify.click();
      await expect(
        page.getByRole("textbox", { name: "Code sent to your new email" }),
      ).toBeVisible();
      expect(requests).toEqual([true, true, true, true]);
    },
  );
}

authTest("cancelling reauthentication never resumes an email change", async ({ page }) => {
  await browserAccount(page, true);
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Change email address" }).click();
  const address = page.getByRole("textbox", { name: "New email address" });
  await fillPrivate(address, `${randomUUID()}@example.invalid`);
  let posts = 0;
  const url = page.url();
  page.on("request", (request) => {
    if (request.url() === url && request.method() === "POST") posts++;
  });
  const send = page.getByRole("button", { name: "Send verification code" });
  await send.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.route(url, (route) => respond(route, accepted), { times: 1 });
  await dialog.getByRole("button", { name: "Send code" }).click();
  const otp = dialog.getByRole("textbox", { name: "Verification code" });
  await correctOtp(page, otp, "123456");
  await rejectOtp(page, otp);
  const verify = dialog.getByRole("button", { exact: true, name: "Verify" });
  await holdSubmission(page, verify, [otp], limited(90));
  const warning = dialog.getByText(/Too many attempts/);
  await expect(warning).toBeVisible();
  await fillPrivate(otp, "1");
  await expect(verify).toBeDisabled();
  await expect(warning).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(send).toBeEnabled();
  await expect(address).toBeEditable();
  expect(posts).toBe(4);
});

authTest(
  "interrupted email change focuses the outcome and announces the warning once",
  async ({ page }) => {
    await browserAccount(page);
    await page.goto("/settings/security");
    await page.getByRole("button", { name: "Change email address" }).click();
    const address = page.getByRole("textbox", { name: "New email address" });
    await fillPrivate(address, `${randomUUID()}@example.invalid`);
    let posts = 0;
    const url = page.url();
    page.on("request", (request) => {
      if (request.url() === url && request.method() === "POST") posts++;
    });
    await holdSubmission(
      page,
      page.getByRole("button", { name: "Send verification code" }),
      [address],
      accepted,
    );
    const current = page.getByRole("textbox", { name: "Code sent to your current email" });
    await correctOtp(page, current, "123456");
    await rejectOtp(page, current, "123456");
    await holdSubmission(
      page,
      page.getByRole("button", { exact: true, name: "Verify" }),
      [current],
      accepted,
    );
    const replacement = page.getByRole("textbox", { name: "Code sent to your new email" });
    await correctOtp(page, replacement, "654321");
    await rejectOtp(page, replacement);
    // The initiating page can disappear on cookie replacement. Capture the empty
    // status in the new card when its heading receives focus.
    const observed = await page.evaluateHandle(() => {
      const result: { region?: Element } = {};
      function capture(event: FocusEvent) {
        if (!(event.target instanceof HTMLHeadingElement)) return;
        document.removeEventListener("focusin", capture);
        const region = document.querySelector('[role="status"]');
        if (region && !region.textContent) result.region = region;
      }
      document.addEventListener("focusin", capture);
      return result;
    });
    await holdSubmission(page, page.getByRole("button", { exact: true, name: "Confirm" }), [
      replacement,
    ]);
    const heading = page.getByRole("heading", { name: "Email change interrupted" });
    await expect(heading).toBeFocused();
    const warning = page
      .getByRole("status")
      .filter({ hasText: /confirm whether your email address/ });
    await expect(warning).toHaveCount(1);
    expect(await warning.evaluate((node, before) => node === before.region, observed)).toBe(true);
    await observed.dispose();
    await expect(page.locator("form")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(warning).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in to an existing account" }),
    ).toBeEnabled();
    await expect(page.getByRole("button", { name: "Return to recovery" })).toBeEnabled();
    expect(posts).toBe(5);
  },
);

authTest(
  "address limits survive edits, other addresses and changes of intent",
  async ({ page }) => {
    const start = new Date("2026-01-01T00:00:00Z");
    await page.clock.install({ time: start });
    await page.goto("/sign-in");
    // Wait for a client-side transition before entering a private value.
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByRole("button", { name: "Sign in to an existing account" }).click();
    const address = page.getByRole("textbox", { name: "Email address" });
    const original = `${randomUUID()}@example.invalid`;
    const other = `${randomUUID()}@example.invalid`;
    await fillPrivate(address, original);
    await page.clock.pauseAt(new Date(start.getTime() + 60000));
    const responses = [accepted, limited(90), limited(15), limited(120), accepted];
    let posts = 0;
    await page.route("/sign-in", (route) => respond(route, responses[posts++]));
    await address.press("Enter");
    const otp = page.getByRole("textbox", { name: "Verification code" });
    await fillPrivate(otp, "123456");
    await otp.press("Enter");
    const verifyWarning = page.getByRole("status").filter({ hasText: /Too many attempts/ });
    const sendWarning = page.getByRole("status").filter({ hasText: /Too many requests/ });
    await expect(verifyWarning).toBeVisible();
    const edit = page.getByRole("button", { name: "Change email" });
    await edit.click();
    await expect(verifyWarning).toBeVisible();
    await address.press("Enter");
    expect(posts).toBe(2);
    await page.clock.fastForward(60000);
    await address.press("Enter");
    await expect(sendWarning).toBeVisible();
    await page.getByRole("button", { name: "Create an account" }).click();
    await expect(sendWarning).toBeVisible();
    await expect(verifyWarning).toBeVisible();
    await fillPrivate(address, other);
    await expect(sendWarning).toHaveCount(0);
    await expect(verifyWarning).toHaveCount(0);
    await address.press("Enter");
    await expect(sendWarning).toBeVisible();
    await fillPrivate(address, original.toUpperCase());
    await page.getByRole("button", { name: "Sign in to an existing account" }).click();
    await expect(verifyWarning).toBeVisible();
    await expect(sendWarning).toBeVisible();
    await page.clock.runFor(14999);
    await expect(sendWarning).toContainText(
      "Too many requests. Please wait before requesting another code.",
    );
    await address.press("Enter");
    expect(posts).toBe(4);
    await page.clock.runFor(1);
    await expect(sendWarning).toHaveCount(0);
    await address.press("Enter");
    const submit = page.getByRole("button", { exact: true, name: "Sign in" });
    await expect(submit).toBeDisabled();
    await page.clock.runFor(14999);
    await expect(verifyWarning).toContainText(
      "Too many attempts. Please wait before trying again.",
    );
    await expect(submit).toBeDisabled();
    await page.clock.runFor(1);
    await expect(verifyWarning).toHaveCount(0);
    await expect(submit).toBeEnabled();
    await edit.click();
    await fillPrivate(address, other);
    await expect(sendWarning).toBeVisible();
    expect(posts).toBe(5);
  },
);

async function startRegistrationCountdown(page: Page) {
  await page.clock.install();
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Create an account" }).click();
  await fillPrivate(
    page.getByRole("textbox", { name: "Email address" }),
    `${randomUUID()}@example.invalid`,
  );
  await page.route(page.url(), (route) => respond(route, accepted), { times: 1 });
  await page.getByRole("button", { name: "Send verification code" }).click();
  const field = page.getByRole("textbox", { name: "Verification code" });
  const submit = page.getByRole("button", { exact: true, name: "Create account" });
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  return { field, submit };
}

authTest(
  "interrupted registration cancels the countdown without erasing its warning",
  async ({ page }) => {
    const { field, submit } = await startRegistrationCountdown(page);
    await fillPrivate(field, "012345");
    await page.route(page.url(), (route) => route.abort(), { times: 1 });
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

authTest("resend availability is announced separately from validation errors", async ({ page }) => {
  const { field, submit } = await startRegistrationCountdown(page);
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
  // Astryx can also announce the message in a separate live region.
  const error = page.locator("form").getByText("Enter the six-digit code.");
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

authTest("validation and resend cannot reset a verification restriction", async ({ page }) => {
  const start = new Date("2026-01-01T00:00:00Z");
  await page.clock.install({ time: start });
  await page.goto("/sign-in");
  const address = page.getByRole("textbox", { name: "Email address" });
  await expect(address).toBeEditable();
  await fillPrivate(address, "invalid");
  await address.press("Enter");
  await expect(address).toHaveAccessibleDescription("Enter a valid email address.");
  await fillPrivate(address, `${randomUUID()}@example.invalid`);
  await expect(address).not.toHaveAttribute("aria-invalid");
  await page.clock.pauseAt(new Date(start.getTime() + 60000));
  let posts = 0;
  const responses = [accepted, limited(90), limited(45), limited(30), accepted];
  await page.route("/sign-in", async (route) => {
    await respond(route, responses[posts++]);
  });
  await address.press("Enter");
  const otp = page.getByRole("textbox", { name: "Verification code" });
  await fillPrivate(otp, "123456");
  await otp.press("Enter");
  const verification = page.getByText(/Too many attempts/);
  await expect(verification).toBeVisible();
  await fillPrivate(otp, "1");
  await otp.press("Enter");
  await expect(verification).toBeVisible();
  expect(posts).toBe(2);
  await page.clock.fastForward(60000);
  await page.getByRole("button", { name: "Resend code" }).click();
  const resend = page.getByText(/Too many requests/);
  await expect(resend).toBeVisible();
  await page.clock.fastForward(29999);
  await expect(verification).toBeVisible();
  const submit = page.getByRole("button", { exact: true, name: "Sign in" });
  await expect(submit).toBeDisabled();
  await page.clock.fastForward(1);
  await expect(verification).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await expect(resend).toBeVisible();
  await otp.press("Enter");
  await expect(otp).toHaveAccessibleDescription("Enter the six-digit code.");
  await expect(resend).toBeVisible();
  await page.clock.fastForward(15000);
  await expect(resend).toHaveCount(0);
  const requestCode = page.getByRole("button", { name: "Resend code" });
  await expect(requestCode).toBeEnabled();
  expect(posts).toBe(3);
  await requestCode.click();
  await expect(resend).toBeVisible();
  await expect(otp).toHaveAccessibleDescription("Enter the six-digit code.");
  await fillPrivate(otp, "123456");
  await expect(otp).not.toHaveAttribute("aria-invalid");
  await expect(resend).toBeVisible();
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  // Leave an error for the successful resend to clear independently of an edit.
  await fillPrivate(otp, "1");
  await otp.press("Enter");
  await expect(otp).toHaveAccessibleDescription("Enter the six-digit code.");
  // Let WebKit schedule the countdown before advancing to its exact deadline.
  await page.clock.runFor(29999);
  await expect(resend).toBeVisible();
  await page.clock.runFor(1);
  await expect(resend).toHaveCount(0);
  await requestCode.click();
  await expect(page.getByRole("button", { name: /Resend in/ })).toBeDisabled();
  await expect(otp).not.toHaveAttribute("aria-invalid");
  await checkPrivate(async () => (await otp.inputValue()) === "");
  expect(posts).toBe(5);
});

authTest.describe("server-rendered forms", () => {
  authTest.use({ javaScriptEnabled: false });

  authTest("a profile withholds private content without JavaScript", async ({ page }) => {
    const email = await browserAccount(page);
    await page.goto("/settings/profile");
    await expect(page.getByRole("status").filter({ hasText: "Checking session…" })).toBeVisible();
    await expect(page.getByTestId("profile-avatar")).toHaveCount(0);
    await expect(page.locator("form")).toHaveCount(0);
    await checkPrivate(async () => (await page.getByText(email, { exact: true }).count()) === 0);
  });

  for (const [label, url, action, count] of [
    ["sign-in", "/sign-in", "Send sign-in code", 1],
    ["recovery", "/sign-in?recovery=1", "Send verification code", 3],
  ] as const) {
    authTest(`${label} waits for hydration before accepting input`, async ({ page }) => {
      await page.goto(url);
      const form = page.locator("form");
      const focusedForm = page.locator("form:focus-within");
      const inputs = form.locator("input");
      const button = form.locator("button").filter({ hasText: action });
      await expect(form).toHaveAttribute("inert", "");
      await expect(inputs).toHaveCount(count);
      await checkPrivate(() =>
        inputs.evaluateAll((fields) =>
          fields.every(
            (field) =>
              field instanceof HTMLInputElement && field.readOnly && !field.hasAttribute("name"),
          ),
        ),
      );
      await expect(button).toBeDisabled();
      await expect(button).toHaveAttribute("type", "button");

      let requested = false;
      await page.route("**/*", (route) => {
        requested = true;
        return route.fulfill({ status: 204 });
      });
      for (const input of await inputs.all()) {
        await input.focus();
        await expect(focusedForm).toHaveCount(0);
        await page.keyboard.press("Enter");
      }
      await page.keyboard.press("Tab");
      await expect(focusedForm).toHaveCount(0);

      // Use normal pointer hit testing even though the action is disabled.
      await button.scrollIntoViewIfNeeded();
      const box = await button.boundingBox();
      if (!box) throw new Error("Expected a visible form action");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(focusedForm).toHaveCount(0);
      expect(requested).toBe(false);
    });
  }
});

authTest(
  "profile feedback follows the saved value and keeps service failures visible",
  async ({ page }) => {
    await browserAccount(page);
    await page.goto("/");
    await page.getByRole("link", { name: "Profile" }).click();
    const name = page.getByRole("textbox", { name: "Display name" });
    const save = page.getByRole("button", { exact: true, name: "Save" });
    await name.fill("   ");
    await save.click();
    await expect(name).toHaveAccessibleDescription("Enter a display name of 1 to 100 characters.");
    await name.fill("First draft");
    await expect(name).not.toHaveAttribute("aria-invalid");
    await holdSubmission(page, save, [name], { data: { name: "First draft" }, ok: true });
    const success = page.getByText("Display name saved.");
    await expect(success).toBeVisible();
    await name.fill("New draft");
    await expect(success).toHaveCount(0);
    for (const result of [{ ok: false, status: 503 }, undefined]) {
      await holdSubmission(page, save, [name], result);
      const unavailable = page.getByText(/unable to process your request/);
      await expect(unavailable).toBeVisible();
      await expect(name).toHaveValue("New draft");
      await name.fill("Another draft");
      await expect(unavailable).toBeVisible();
      await name.fill("New draft");
    }
  },
);
