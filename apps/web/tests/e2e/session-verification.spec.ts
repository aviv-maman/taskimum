import { expect, type Page, type Route } from "@playwright/test";
import { authTest, checkPrivate } from "./auth-test";
import { browserAccount } from "./browser-account";

const current = "/api/v1/sessions/current";
const profile = "/settings/profile";
const revoked = { json: {}, status: 401 };
const switched = { json: { renewAfter: null, sessionId: "another-session" } };
const outage = { json: { wait: 60 }, status: 503 };

async function visibility(page: Page, state: "visible" | "hidden") {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
    if (value === "visible") window.dispatchEvent(new Event("focus"));
  }, state);
}

async function openProfile(page: Page, mode: "hidden" | "messaging" | "visible" = "visible") {
  await browserAccount(page);
  await page.addInitScript((initial) => {
    if (initial !== "messaging")
      Object.defineProperty(window, "BroadcastChannel", { value: undefined });
    if (initial === "hidden")
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  }, mode);
  const reads: Route[] = [];
  const renewals: Route[] = [];
  await page.route(current, (route) => {
    reads.push(route);
  });
  await page.route(`${current}/renew`, (route) => {
    renewals.push(route);
  });
  await page.goto(profile);
  const field = page.locator('input[autocomplete="name"]');
  if (mode === "hidden") {
    // The mounted boundary has observed the hidden document.
    await expect(page.locator('[role="status"] + [hidden]')).toHaveCount(1);
  } else {
    const initial = await waitForRequest(reads, 1);
    await expect(field).toHaveCount(0);
    await initial.continue();
    await expect(field).toBeEditable();
    reads.shift();
    await field.fill("Unsaved draft");
    await field.focus();
  }
  const retry = page.getByRole("button", { name: "Try again" });

  return { field, reads, renewals, retry };
}

async function waitForRequest(routes: Route[], number: number) {
  await expect.poll(() => routes.length).toBe(number);
  const request = routes[number - 1];
  if (!request) throw new Error("Expected a pending request");

  return request;
}

// Observe the boundary itself. A reveal followed by another hide in the same task
// can slip past visibility assertions made only at the end of the request.
async function watchConcealment(page: Page) {
  return page.getByTestId("profile-avatar").evaluateHandle((avatar) => {
    const root = avatar.closest<HTMLElement>("[hidden]");
    if (!root) throw new Error("Expected a concealed profile");
    let revealed = false;
    const observer = new MutationObserver((changes) => {
      if (!root.hidden || changes.some((change) => change.oldValue === null)) revealed = true;
    });
    observer.observe(root, { attributeFilter: ["hidden"], attributeOldValue: true });
    return () => revealed || !root.hidden;
  });
}

async function startRead(page: Page, reads: Route[]) {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  return waitForRequest(reads, 1);
}

async function returnToTab(page: Page) {
  await visibility(page, "hidden");
  await visibility(page, "visible");
}

for (const stale of ["same session", "revoked", "changed account"] as const) {
  authTest(`a stale ${stale} result cannot settle a newer verification`, async ({ page }) => {
    const { field, reads, renewals } = await openProfile(page);
    const first = await startRead(page, reads);
    const watch = await watchConcealment(page);
    await returnToTab(page);
    await returnToTab(page);
    expect(reads.length).toBe(1);
    if (stale === "same session") await first.continue();
    else await first.fulfill(stale === "revoked" ? revoked : switched);
    const latest = await waitForRequest(reads, 2);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(field).toBeHidden();
    const outside = page.getByRole("radio", { name: "Dark" });
    if (stale === "changed account") await outside.focus();
    expect(await watch.evaluate((revealed) => revealed())).toBe(false);
    await latest.continue();
    await expect(field).toBeVisible();
    await expect(stale === "changed account" ? outside : field).toBeFocused();
    await expect(field).toHaveValue("Unsaved draft");
    expect(reads.length).toBe(2);
    expect(renewals.length).toBe(0);
  });
}

authTest("a second hide cancels a waiting verification until the next return", async ({ page }) => {
  const { field, reads, renewals } = await openProfile(page);
  const first = await startRead(page, reads);
  const watch = await watchConcealment(page);
  await returnToTab(page);
  await visibility(page, "hidden");
  const completed = page.waitForResponse(current);
  await first.continue();
  await (await completed).finished();
  await expect(field).toBeHidden();
  expect(await watch.evaluate((revealed) => revealed())).toBe(false);
  expect(reads.length).toBe(1);
  expect(renewals.length).toBe(0);

  await visibility(page, "visible");
  const latest = await waitForRequest(reads, 2);
  expect(await watch.evaluate((revealed) => revealed())).toBe(false);
  await latest.continue();
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Unsaved draft");
  expect(reads.length).toBe(2);
  expect(renewals.length).toBe(0);
});

authTest("a fresh outage conceals drafts and dismisses the old dialog", async ({ page }) => {
  const { field, reads, retry } = await openProfile(page);
  await page.getByRole("button", { exact: true, name: "Sign out" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  const first = await startRead(page, reads);
  const watch = await watchConcealment(page);
  await returnToTab(page);
  await first.continue();
  const latest = await waitForRequest(reads, 2);
  expect(await watch.evaluate((revealed) => revealed())).toBe(false);
  await latest.fulfill(outage);
  await expect(retry).toBeFocused();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(field).toBeHidden();
  expect(await watch.evaluate((revealed) => revealed())).toBe(false);
});

for (const invalid of ["revoked", "changed account"] as const) {
  authTest(`a current ${invalid} response discards the previous view`, async ({ page }) => {
    const { reads } = await openProfile(page);
    const first = await startRead(page, reads);
    await returnToTab(page);
    await first.continue();
    const latest = await waitForRequest(reads, 2);
    const target = invalid === "revoked" ? profile : "/";
    await page.route(target, (route) =>
      route.fulfill({ body: "<main>Reloaded</main>", contentType: "text/html" }),
    );
    await latest.fulfill(invalid === "revoked" ? revoked : switched);
    await expect(page.getByText("Reloaded")).toBeVisible();
    await expect(page).toHaveURL(new URL(target, page.url()).href);
    await expect(page.getByTestId("profile-avatar")).toHaveCount(0);
    expect(reads.length).toBe(2);
  });
}

authTest(
  "an obsolete outage still enforces the cooldown without revealing the draft",
  async ({ page }) => {
    const start = new Date("2026-01-01T00:00:00Z");
    await page.clock.install({ time: start });
    const { field, reads, renewals, retry } = await openProfile(page);
    await page.clock.pauseAt(new Date(start.getTime() + 60000));
    const first = await startRead(page, reads);
    await returnToTab(page);
    await first.fulfill(outage);
    await expect(retry).toBeFocused();
    await returnToTab(page);
    await page.clock.fastForward(59999);
    await retry.press("Enter");
    await expect(field).toBeHidden();
    await page.clock.runFor(1);
    expect(reads.length).toBe(1);
    await retry.press("Enter");
    await (await waitForRequest(reads, 2)).continue();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("Unsaved draft");
    expect(renewals.length).toBe(0);
  },
);

authTest(
  "a profile made visible before hydration conceals the previous account",
  async ({ page }) => {
    const original = await browserAccount(page);
    await page.addInitScript(() => {
      Object.defineProperty(window, "BroadcastChannel", { value: undefined });
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    });
    const scripts = Promise.withResolvers<void>();
    let blocked = false;
    await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async (route) => {
      blocked = true;
      await scripts.promise;
      await route.continue();
    });
    const reads: Route[] = [];
    await page.route(current, (route) => {
      reads.push(route);
    });
    // Keep the original document and its observer alive after the redirect.
    await page.route("/", (route) => route.fulfill({ status: 204 }));
    const loading = page.getByRole("status").filter({ hasText: "Checking session…" });
    const avatar = page.getByTestId("profile-avatar");
    try {
      await page.goto(profile, { waitUntil: "commit" });
      await loading.waitFor({ state: "attached" });
      await expect.poll(() => blocked).toBe(true);
      await expect(avatar).toHaveCount(0);
      // Replace the shared cookie without notifying the document. This independent
      // fixture check uses the context cookie jar without releasing a page request.
      const replacement = await browserAccount(page);
      await checkPrivate(async () => {
        const response = await page.request.get(current, {
          headers: { "x-taskimum-action": "reconcile" },
        });
        return (
          original !== replacement &&
          response.ok() &&
          (await response.json()).user.email === replacement
        );
      });
      const watch = await page.evaluateHandle((email) => {
        let exposed = false;
        function sample() {
          // biome-ignore lint/performance/useDomNodeTextContent: Check rendered text only. Next.js data can contain the email.
          if (document.visibilityState === "visible" && document.body.innerText.includes(email))
            exposed = true;
        }
        document.addEventListener("visibilitychange", sample);
        new MutationObserver(sample).observe(document.body, {
          attributes: true,
          characterData: true,
          childList: true,
          subtree: true,
        });
        return () => {
          sample();
          return exposed;
        };
      }, original);
      await visibility(page, "visible");
      await expect(loading).toBeVisible();
      expect(await watch.evaluate((sample) => sample())).toBe(false);
      expect(reads.length).toBe(0);
      scripts.resolve();
      const first = await waitForRequest(reads, 1);
      await expect(loading).toBeVisible();
      await expect(avatar).toHaveCount(0);
      expect(await watch.evaluate((sample) => sample())).toBe(false);
      const redirect = page.waitForRequest("/");
      await first.continue();
      expect((await redirect).isNavigationRequest()).toBe(true);
      expect(await watch.evaluate((sample) => sample())).toBe(false);
      await expect(avatar).toHaveCount(0);
      expect(reads.length).toBe(1);
    } finally {
      scripts.resolve();
    }
  },
);

authTest("an initial outage withholds the profile until a successful retry", async ({ page }) => {
  await page.clock.install();
  await browserAccount(page);
  const reads: Route[] = [];
  await page.route(current, (route) => {
    reads.push(route);
  });
  await page.goto(profile);
  const first = await waitForRequest(reads, 1);
  const avatar = page.getByTestId("profile-avatar");
  const loading = page.getByRole("status").filter({ hasText: "Checking session…" });
  await expect(loading).toBeVisible();
  await expect(avatar).toHaveCount(0);
  await first.fulfill(outage);
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeFocused();
  await expect(loading).toHaveCount(0);
  await expect(avatar).toHaveCount(0);
  await retry.press("Enter");
  await page.clock.fastForward(61000);
  expect(reads.length).toBe(1);
  await retry.press("Enter");
  const second = await waitForRequest(reads, 2);
  await expect(avatar).toHaveCount(0);
  await second.continue();
  await expect(avatar).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(reads.length).toBe(2);
});

authTest("a page loaded hidden verifies on its first visible period", async ({ page }) => {
  const { field, reads, renewals } = await openProfile(page, "hidden");
  await expect(field).toBeHidden();
  expect(reads.length).toBe(0);
  await visibility(page, "visible");
  const first = await waitForRequest(reads, 1);
  await expect(field).toBeHidden();
  await first.continue();
  await expect(field).toBeVisible();
  expect(reads.length).toBe(1);
  expect(renewals.length).toBe(0);
});

authTest(
  "a sign-out notification discards a draft while verification is pending",
  async ({ page }) => {
    const { reads } = await openProfile(page, "messaging");
    const first = await startRead(page, reads);
    await returnToTab(page);
    await first.continue();
    await waitForRequest(reads, 2);
    // Leave the original document loaded so navigation itself cannot remove the draft.
    await page.route("/sign-in", (route) => route.fulfill({ status: 204 }));
    const redirect = page.waitForRequest("/sign-in");
    await page.evaluate(() => {
      const channel = new BroadcastChannel("taskimum.auth");
      channel.postMessage("sign-out");
      channel.close();
    });
    expect((await redirect).isNavigationRequest()).toBe(true);
    await expect(page.getByTestId("profile-avatar")).toHaveCount(0);
    await expect(page).toHaveURL(new URL(profile, page.url()).href);
  },
);

async function startRenewal(page: Page) {
  const view = await openProfile(page);
  const { field, reads, renewals } = view;
  const first = await startRead(page, reads);
  const response = await first.fetch();
  const data = await response.json();
  await first.fulfill({ json: { ...data, renewAfter: new Date(0).toISOString() }, response });
  // WebKit can retain focus while the verification still conceals the field.
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  await page.keyboard.press("Shift");
  const renewal = await waitForRequest(renewals, 1);
  expect(renewal.request().postDataJSON().mode).toBe("renew");

  return { ...view, renewal };
}

authTest("a renewal lookup started before hiding cannot settle the return", async ({ page }) => {
  const { field, reads, renewals, renewal } = await startRenewal(page);
  await renewal.fulfill({ json: { renewAfter: null } });
  const renewalRead = await waitForRequest(reads, 2);
  await returnToTab(page);
  const watch = await watchConcealment(page);
  expect(reads.length).toBe(2);
  await renewalRead.fulfill(revoked);
  const latest = await waitForRequest(reads, 3);
  expect(await watch.evaluate((revealed) => revealed())).toBe(false);
  await latest.continue();
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  await page.keyboard.press("Shift");
  expect(renewals.length).toBe(1);
  expect(reads.length).toBe(3);
});

authTest("a tab return during interrupted renewal preserves cookie recovery", async ({ page }) => {
  await page.clock.install();
  const { field, reads, renewals, renewal, retry } = await startRenewal(page);
  await returnToTab(page);
  await expect(field).toBeHidden();
  expect(reads.length).toBe(1);
  await renewal.fulfill(outage);
  await expect(retry).toBeFocused();
  await page.clock.fastForward(61000);
  expect(reads.length).toBe(1);
  await retry.press("Enter");
  const latest = await waitForRequest(reads, 2);
  await latest.continue();
  await expect(field).toBeVisible();
  await expect(field).toBeFocused();
  expect(renewals.length).toBe(1);
  await page.keyboard.press("Shift");
  const cookie = await waitForRequest(renewals, 2);
  expect(cookie.request().postDataJSON().mode).toBe("cookie-only");
  await cookie.continue();
  const confirmed = await waitForRequest(reads, 3);
  await confirmed.continue();
  await expect(field).toHaveValue("Unsaved draft");
});
