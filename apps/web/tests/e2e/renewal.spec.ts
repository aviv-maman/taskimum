import { expect } from "@playwright/test";
import { authTest } from "./auth-test";
import { browserAccount } from "./browser-account";

authTest("renewal ignores fast, slow and changing browser clocks", async ({ page }) => {
  authTest.setTimeout(60000);
  await browserAccount(page);
  const now = Date.now();
  const skew = 48 * 3600 * 1000;
  await page.clock.install({ time: now + skew });
  const current = "/api/v1/sessions/current";
  let renewals = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === `${current}/renew`) renewals++;
  });
  await page.goto("/");
  const dark = page.getByRole("radio", { name: "Dark" });
  // Let the appearance action finish its server render before simulating a new renewal time.
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/",
  );
  await dark.click();
  await (await saved).finished();
  await expect(dark).toBeChecked();

  const interact = () => page.keyboard.press("Shift");
  await interact();
  await interact();
  await page.clock.setSystemTime(now - skew);
  await interact();
  expect(renewals).toBe(0);

  await page.route(
    current,
    async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      const renewAfter = new Date(Date.parse(response.headers().date ?? "") + 10000).toISOString();
      await route.fulfill({ json: { ...data, renewAfter }, response });
    },
    { times: 1 },
  );
  const observed = page.waitForResponse(current);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await (await observed).finished();
  await expect(dark).toBeVisible();
  await page.clock.setSystemTime(now + skew);
  await interact();
  await page.clock.setSystemTime(now - skew);
  await page.clock.fastForward(11000);
  expect(renewals).toBe(0);
  const reconciled = page.waitForResponse(current);
  await interact();
  await (await reconciled).finished();
  await page.clock.setSystemTime(now + skew);
  await interact();
  await interact();
  expect(renewals).toBe(1);
});

authTest(
  "interrupted renewal waits, reconciles and only then recovers the cookie",
  async ({ page }) => {
    authTest.setTimeout(60000);
    await browserAccount(page);
    await page.clock.install();
    await page.goto("/");
    const appearance = page.getByRole("radio", { name: "Dark" });
    await appearance.click();
    await expect(appearance).toBeChecked();
    const current = "/api/v1/sessions/current";
    const calls: string[] = [];
    await page.route(current, async (route) => {
      const response = await route.fetch();
      calls.push("read");
      if (calls.length === 1) {
        const data = await response.json();
        await route.fulfill({ json: { ...data, renewAfter: new Date(0).toISOString() }, response });
      } else await route.fulfill({ response });
    });
    await page.route(`${current}/renew`, async (route) => {
      const mode = route.request().postDataJSON().mode;
      calls.push(mode);
      if (mode === "renew") await route.fulfill({ json: { wait: 60 }, status: 503 });
      else await route.continue();
    });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => calls.length).toBe(1);
    await expect(appearance).toBeVisible();

    const interaction = () => page.keyboard.press("Shift");
    const failure = page.waitForResponse(`${current}/renew`);
    await interaction();
    await (await failure).finished();
    await page.clock.fastForward(31000);
    await interaction();
    await page.clock.fastForward(30000);
    expect(calls).toEqual(["read", "renew"]);
    const lookup = page.waitForResponse(current);
    await interaction();
    await (await lookup).finished();
    expect(calls).toEqual(["read", "renew", "read"]);
    await interaction();
    await expect.poll(() => calls).toEqual(["read", "renew", "read", "cookie-only", "read"]);
  },
);
