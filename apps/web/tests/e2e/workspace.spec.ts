import { type Browser, expect, type Page } from "@playwright/test";
import { authTest, checkPrivate } from "./auth-test";
import { register } from "./registration";

async function open(page: Page) {
  await register(page);
  const link = page.getByRole("link", { name: "Workspace settings" });
  await link.focus();
  await link.press("Enter");
  await expect(page).toHaveURL(/\/workspaces\/ws-[a-f0-9]{24}\/settings$/);
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
}

const name = (page: Page) => page.getByRole("textbox", { name: "Workspace name" });

const save = (page: Page) => page.getByRole("button", { name: "Save changes" });

authTest(
  "workspace editing preserves submitted fields and focus during a delayed save",
  async ({ page, browser }) => {
    authTest.setTimeout(60000);
    await open(page);
    await authTest.step(
      "a verification outage conceals drafts and dismisses overlays without reloading",
      async () => {
        const tab = await page.context().newPage();
        try {
          await tab.goto(page.url());
          await verifyOutage(tab);
        } finally {
          await tab.close();
        }
      },
    );
    const cancel = page.getByRole("button", { name: "Cancel" });
    await expect(save(page)).toBeDisabled();
    await name(page).fill("Draft");
    await authTest.step("dismiss Back without losing the draft, then accept Back", async () => {
      const url = page.url();
      const prompts: string[] = [];
      page.once("dialog", (dialog) => {
        prompts.push(dialog.type());
        return dialog.dismiss();
      });
      await page.evaluate(() => history.back());
      await expect.poll(() => prompts).toEqual(["confirm"]);
      await expect(page).toHaveURL(url);
      await expect(name(page)).toHaveValue("Draft");
      page.once("dialog", (dialog) => {
        prompts.push(dialog.type());
        return dialog.accept();
      });
      await page.evaluate(() => history.back());
      await expect(page.getByRole("heading", { name: "All projects" })).toBeVisible();
      expect(prompts).toEqual(["confirm", "confirm"]);
      await page.getByRole("link", { name: "Workspace settings" }).click();
      await expect(name(page)).toHaveValue("Personal workspace");
      await name(page).fill("Draft");
    });
    for (const mode of ["native", "fallback"] as const) {
      await authTest.step(`restore the exact history entry with ${mode} positions`, async () => {
        const tab = await page.context().newPage();
        try {
          await workspaceHistory(tab, mode);
        } finally {
          await tab.close();
        }
      });
    }
    const savedTheme = page.waitForResponse((response) => response.request().method() === "POST");
    await page.getByRole("radio", { name: "Dark" }).click();
    await (await savedTheme).finished();
    await expect(name(page)).toHaveValue("Draft");
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("link", { name: "All projects" }).click();
    await expect(name(page)).toHaveValue("Draft");
    await authTest.step("guard the brand without reloading the document", () =>
      brandNavigation(page),
    );
    await name(page).fill("Discard");
    await cancel.click();
    await expect(name(page)).toHaveValue("Personal workspace");
    await name(page).fill("  Planning  ");
    const zone = page.getByRole("button", { name: /Time zone/ });
    await zone.click();
    await page.getByPlaceholder("Search time zones").fill("Asia/Jerusalem");
    await page.getByText("Asia/Jerusalem", { exact: true }).click();
    const release = Promise.withResolvers<void>();
    let requests = 0;
    await page.route("**/settings", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      requests++;
      const response = await route.fetch();
      await release.promise;
      await route.fulfill({ response });
    });
    await save(page).press("Enter");
    try {
      await expect(name(page)).toBeDisabled();
      await expect(zone).toBeDisabled();
      await expect(cancel).toBeDisabled();
      await expect(save(page)).toBeDisabled();
      await expect(page.getByRole("form")).toBeFocused();
      await expect(page.getByRole("form")).not.toHaveCSS("outline-style", "none");
      await page.keyboard.press("Enter");
    } finally {
      release.resolve();
    }
    await expect(page.getByText("Changes saved.")).toBeVisible();
    expect(requests).toBe(1);
    await expect(name(page)).toHaveValue("Planning");
    await page.reload();
    await expect(name(page)).toHaveValue("Planning");
    await expect(zone).toHaveAccessibleName("Time zone Asia/Jerusalem");
    await page.unroute("**/settings");
    await authTest.step(
      "restore interaction and preserve focus outside the form after failure",
      () => failedSave(page),
    );
    await page.unroute("**/settings");
    await authTest.step("ignore pending reads and successful saves after switching accounts", () =>
      switchAccounts(page, browser),
    );
  },
);

authTest(
  "conflicting workspace drafts require deliberate resolution and another save",
  async ({ page, context }) => {
    authTest.setTimeout(60000);
    await open(page);
    await authTest.step("review time zones missing from the initial list", () =>
      unfamiliarZones(page),
    );
    const other = await context.newPage();
    await other.goto(page.url());
    await name(other).fill("Draft");
    await name(page).fill("First");
    await save(page).click();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    await save(other).click();
    await expect(other.getByText(/saved value is First/)).toBeVisible();
    await name(other).fill("Personal workspace");
    await dismissBrand(other);
    await expect(other.getByText(/saved value is First/)).toBeVisible();
    await name(other).fill("Draft");
    await expect(save(other)).toBeDisabled();
    const conflict = other.getByRole("group", { name: "Workspace name" });
    await conflict.getByRole("button", { name: "Keep my change" }).click();
    await expect(name(other)).toBeFocused();
    await expect(name(other)).toHaveValue("Draft");
    await expect(conflict).toHaveCount(0);
    await expect(save(other)).toBeEnabled();
    await authTest.step("Cancel after Keep my change restores the reviewed value", async () => {
      await other.getByRole("button", { name: "Cancel" }).click();
      await expect(name(other)).toHaveValue("First");
      await expect(save(other)).toBeDisabled();
      await name(other).fill("Draft");
    });
    await name(page).fill("Second");
    await save(page).click();
    await expect(save(page)).toBeDisabled();
    await expect(page.getByText("Changes saved.")).toBeVisible();
    await save(other).click();
    await expect(other.getByText(/saved value is Second/)).toBeVisible();
    await conflict.getByRole("button", { name: "Use saved value" }).click();
    await expect(name(other)).toBeFocused();
    await expect(conflict).toHaveCount(0);
    await expect(name(other)).toHaveValue("Second");
    await expect(save(other)).toBeDisabled();
    await authTest.step("Cancel after Use saved value restores the reviewed value", async () => {
      await name(other).fill("Another draft");
      await other.getByRole("button", { name: "Cancel" }).click();
      await expect(name(other)).toHaveValue("Second");
      await expect(save(other)).toBeDisabled();
    });
    await authTest.step("merge independent edits and resolve both fields separately", () =>
      mergeChanges(page, other),
    );
    await authTest.step(
      "detect a time zone change between a name conflict and the authorized read",
      () => interveningChange(page, other),
    );
    await authTest.step("discard delayed conflicts after losing the browser session", async () => {
      await name(page).fill("First tab");
      await name(other).fill("Second tab");
      await save(page).click();
      await expect(page.getByText("Changes saved.")).toBeVisible();
      await other.route("**/settings", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        const response = await route.fetch();
        await context.clearCookies({ name: "taskimum.session_token" });
        await route.fulfill({ response });
      });
      await save(other).click();
      await expect(other.getByRole("heading", { exact: true, name: "Sign in" })).toBeVisible();
      await expect(name(other)).toHaveCount(0);
      await expect(other.getByRole("button", { name: "Keep my change" })).toHaveCount(0);
    });
  },
);

const brand = (page: Page) => page.getByRole("banner").getByRole("link", { name: "Taskimum" });

async function unfamiliarZones(page: Page) {
  const other = await page.context().newPage();
  await other.addInitScript(() => {
    const supported = Intl.supportedValuesOf;
    Intl.supportedValuesOf = (key) =>
      supported(key).filter((value) => value !== "Asia/Tokyo" && value !== "Europe/Paris");
  });
  await other.goto(page.url());
  const trigger = other.getByRole("button", { name: /Time zone/ });
  for (const value of ["Asia/Tokyo", "Europe/Paris"]) {
    await zone(other, "Asia/Jerusalem");
    await zone(page, value);
    await submit(page);
    await save(other).click();
    await other.getByRole("button", { name: "Keep my change" }).press("Enter");
    await expect(trigger).toBeFocused();
    await other.getByRole("button", { name: "Cancel" }).click();
    await expect(trigger).toHaveAccessibleName(`Time zone ${value}`);
    await expect(save(other)).toBeDisabled();
  }
  await other.close();
  await zone(page, "UTC");
  await submit(page);
}

async function dismissBrand(page: Page) {
  const prompts: string[] = [];
  page.once("dialog", (dialog) => {
    prompts.push(dialog.type());
    return dialog.dismiss();
  });
  await brand(page).click();
  expect(prompts).toEqual(["confirm"]);
}

async function brandNavigation(page: Page) {
  const original = await page.evaluateHandle(() => document);
  await dismissBrand(page);
  await expect(name(page)).toHaveValue("Draft");
  if (page.context().browser()?.browserType().name() === "chromium") {
    const opened = page.context().waitForEvent("page");
    await brand(page).click({ modifiers: ["ControlOrMeta"] });
    const tab = await opened;
    await expect(tab.getByRole("heading", { name: "All projects" })).toBeVisible();
    await tab.close();
    await expect(name(page)).toHaveValue("Draft");
  }
  page.once("dialog", (dialog) => dialog.accept());
  await brand(page).press("Enter");
  await expect(page.getByRole("heading", { name: "All projects" })).toBeVisible();
  expect(await original.evaluate((doc) => doc === document)).toBe(true);
  await original.dispose();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await page.getByRole("link", { name: "Workspace settings" }).click();
  await expect(name(page)).toHaveValue("Personal workspace");
}

async function workspaceHistory(page: Page, mode: "native" | "fallback") {
  if (mode === "fallback") {
    await page.addInitScript(() => {
      Object.defineProperty(window, "navigation", { configurable: true, value: undefined });
    });
  }
  await page.goto("/");
  // Leave an entry on either side and an earlier visit with the same settings URL.
  for (const position of [1, 3]) {
    await page.getByRole("link", { name: "Workspace settings" }).click();
    await expect(name(page)).toBeVisible();
    await page.evaluate((entry) => {
      history.replaceState({ ...history.state, reviewedEntry: entry }, "");
    }, position);
    await page.getByRole("link", { name: "All projects" }).click();
  }
  await expect(page.getByRole("link", { name: "Workspace settings" })).toBeVisible();
  await page.goBack();
  await name(page).fill("Preserved draft");
  const url = page.url();

  const entry = () => page.evaluate(() => history.state?.reviewedEntry);
  await expect.poll(entry).toBe(3);

  async function dismiss(delta: number, expected: number) {
    const warning = page.waitForEvent("dialog");
    await page.evaluate((steps) => history.go(steps), delta);
    const dialog = await warning;
    expect(dialog.type()).toBe("confirm");
    await dialog.dismiss();
    await expect(page).toHaveURL(url);
    await expect.poll(entry).toBe(expected);
    await expect(name(page)).toHaveValue("Preserved draft");
  }

  for (const delta of [-1, 1, -3]) await dismiss(delta, 3);

  // Moving between visits to the same URL changes where a dismissed Back must return.
  await page.evaluate(() => history.go(-2));
  await expect.poll(entry).toBe(1);
  await expect(name(page)).toHaveValue("Preserved draft");
  await dismiss(-1, 1);
}

async function switchAccounts(page: Page, browser: Browser) {
  const alternate = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const second = await alternate.newPage();
    await register(second);
    const destination = await second
      .getByRole("link", { name: "Workspace settings" })
      .getAttribute("href");
    if (!destination || page.url().endsWith(destination))
      throw new Error("Expected a different workspace");
    const reviewer = await page.context().newPage();
    await reviewer.goto(page.url());
    await name(reviewer).fill("Different");
    const reader = await page.context().newPage();
    const release = Promise.withResolvers<void>();
    const pendingRead = Promise.withResolvers<void>();
    const pendingSave = Promise.withResolvers<void>();
    await reader.route(
      "**/settings",
      async (route) => {
        expect(route.request().method()).toBe("GET");
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        pendingRead.resolve();
        await release.promise;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await page.route(
      "**/settings",
      async (route) => {
        expect(route.request().method()).toBe("POST");
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        pendingSave.resolve();
        await release.promise;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    const opened = reader.goto(page.url(), { waitUntil: "commit" });
    try {
      await pendingRead.promise;
      await save(page).click();
      await pendingSave.promise;
      const witness = await page.context().newPage();
      await witness.goto(page.url());
      await expect(name(witness)).toHaveValue("Unsaved");
      await witness.close();
      const reading = Promise.withResolvers<void>();
      let requests = 0;
      await reviewer.route("**/settings", async (route) => {
        if (route.request().method() !== "POST" || ++requests !== 2) return route.continue();
        const response = await route.fetch();
        reading.resolve();
        await release.promise;
        await route.fulfill({ response });
      });
      await save(reviewer).click();
      await reading.promise;
      // Simulate a missed cross-tab notification with a second, valid credential.
      await checkPrivate(async () => {
        const session = (await alternate.cookies()).find(
          (item) => item.name === "taskimum.session_token",
        );
        if (!session) return false;
        await page.context().addCookies([session]);
        return true;
      });
    } finally {
      release.resolve();
    }
    await opened;
    for (const tab of [page, reader, reviewer]) {
      await expect(tab.getByRole("link", { name: "Workspace settings" })).toHaveAttribute(
        "href",
        destination,
      );
      await expect(name(tab)).toHaveCount(0);
      await expect(tab.getByText("Changes saved.")).toHaveCount(0);
    }
  } finally {
    await alternate.close();
  }
}

async function zone(target: Page, value: string) {
  await target.getByRole("button", { name: /Time zone/ }).click();
  await target.getByPlaceholder("Search time zones").fill(value);
  await target.getByRole("option", { exact: true, name: value }).click();
}

async function submit(target: Page) {
  await save(target).click();
  await expect(target.getByText("Changes saved.")).toBeVisible();
}

async function interveningChange(page: Page, other: Page) {
  await name(other).fill("Local name");
  await zone(other, "Europe/Paris");
  await name(page).fill("Remote name");
  await submit(page);
  // Hold the first action response after the failed PATCH and before the follow-up read.
  const failed = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await other.route(
    "**/settings",
    async (route) => {
      const response = await route.fetch();
      failed.resolve();
      await release.promise;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await save(other).click();
  try {
    await failed.promise;
    await zone(page, "Asia/Jerusalem");
    await submit(page);
  } finally {
    release.resolve();
  }
  await expect(other.getByText(/saved value is Remote name/)).toBeVisible();
  const keep = other.getByRole("button", { name: "Keep my change" });
  await expect(keep).toHaveCount(1);
  await keep.click();
  await save(other).click();
  await expect(other.getByText("saved value is Asia/Jerusalem")).toBeVisible();
  await expect(name(other)).toHaveValue("Local name");
  await other.getByRole("button", { name: "Use saved value" }).click();
  await other.getByRole("button", { name: "Cancel" }).click();
  await expect(name(other)).toHaveValue("Remote name");
  await expect(other.getByRole("button", { name: /Time zone/ })).toHaveAccessibleName(
    "Time zone Asia/Jerusalem",
  );
}

async function mergeChanges(page: Page, other: Page) {
  await name(page).fill("Shared");
  await submit(page);
  await zone(other, "Asia/Jerusalem");
  await submit(other);
  await expect(name(other)).toHaveValue("Shared");
  await page.reload();
  await name(page).fill("Changed");
  await zone(page, "Europe/Paris");
  await name(other).fill("My change");
  await zone(other, "Asia/Tokyo");
  await submit(page);
  await save(other).click();
  const use = other.getByRole("button", { name: "Use saved value" });
  await expect(use).toHaveCount(2);
  await other
    .getByRole("group", { name: "Workspace name" })
    .getByRole("button", { name: "Use saved value" })
    .press("Enter");
  await expect(name(other)).toBeFocused();
  await expect(save(other)).toBeDisabled();
  await other
    .getByRole("group", { name: "Time zone" })
    .getByRole("button", { name: "Keep my change" })
    .press("Space");
  await expect(other.getByRole("button", { name: /Time zone/ })).toBeFocused();
  await expect(other.getByPlaceholder("Search time zones")).toBeHidden();
  await expect(other.getByRole("button", { name: /Time zone/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(name(other)).toHaveValue("Changed");
  await submit(other);
  await page.reload();
  await expect(page.getByRole("button", { name: /Time zone/ })).toHaveAccessibleName(
    "Time zone Asia/Tokyo",
  );
}

async function failedSave(page: Page) {
  await name(page).fill("Unsaved");
  const release = Promise.withResolvers<void>();
  await page.route("**/settings", async (route) => {
    await release.promise;
    await route.fulfill({ body: "Unavailable", status: 503 });
  });
  await save(page).click();
  const back = page.getByRole("link", { name: "All projects" });
  await back.focus();
  release.resolve();
  await expect(name(page)).toBeEnabled();
  await expect(name(page)).toHaveValue("Unsaved");
  await expect(back).toBeFocused();
  await expect(save(page)).toBeEnabled();
}

async function verifyOutage(page: Page) {
  await page.clock.install();
  const current = "/api/v1/sessions/current";
  const retry = page.getByRole("button", { name: "Try again" });
  const draft = name(page);
  await draft.fill("Do not discard");
  const requests: string[] = [];
  await page.route(current, async (route) => {
    requests.push(route.request().method());
    if (requests.length % 2 === 1) return route.fulfill({ json: { wait: 30 }, status: 503 });
    return route.continue();
  });

  async function outage() {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(retry).toBeFocused();
    await expect(draft).toBeHidden();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page.getByPlaceholder("Search time zones")).toBeHidden();
    const before = requests.length;
    await retry.press("Enter");
    await page.clock.fastForward(31000);
    expect(requests).toHaveLength(before);
    await retry.press("Enter");
    await expect(draft).toHaveValue("Do not discard");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  }
  await outage();
  await expect(draft).toBeFocused();
  await page.getByRole("button", { exact: true, name: "Sign out" }).press("Enter");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await outage();
  await page.getByRole("button", { name: /Time zone/ }).click();
  await expect(page.getByPlaceholder("Search time zones")).toBeVisible();
  await outage();
  await expect(page.getByPlaceholder("Search time zones")).toBeHidden();
  expect(requests).toEqual(Array(6).fill("GET"));
  await draft.focus();
  const pending = Promise.withResolvers<void>();
  await page.route(
    current,
    async (route) => {
      await pending.promise;
      await route.continue();
    },
    { times: 1 },
  );
  const settled = page.waitForResponse(current);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const header = brand(page);
  try {
    await expect(draft).toBeHidden();
    await header.focus();
  } finally {
    pending.resolve();
  }
  await (await settled).finished();
  await expect(draft).toBeVisible();
  await expect(header).toBeFocused();
}
