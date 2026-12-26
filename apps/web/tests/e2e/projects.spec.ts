import { expect, test } from "@playwright/test";
import { authTest, checkPrivate } from "./auth-test";
import { register } from "./registration";

authTest(
  "projects load on the test origin and appearance follows the keyboard",
  async ({ page, baseURL, browserName }) => {
    await register(page);
    await page.goto("/");
    await expect(page).toHaveURL(`${baseURL}/`);
    const html = page.locator("html");
    await expect(html).toHaveAttribute("lang", "en");
    await expect(html).toHaveAttribute("dir", "ltr");
    await expect(page.getByRole("banner")).toHaveCount(1);
    const main = page.getByRole("main");
    await expect(main).toHaveCount(1);
    await expect(main.getByRole("heading", { level: 1, name: "All projects" })).toBeVisible();
    await expect(main.getByRole("heading", { level: 2, name: "No projects yet" })).toBeVisible();
    const skip = page.getByRole("link", { name: "Skip to content" });
    if (browserName === "webkit") {
      // Playwright WebKit on Windows skips even plain links when tabbing.
      await expect(skip).toHaveJSProperty("tabIndex", 0);
      await skip.focus();
    } else {
      await page.keyboard.press("Tab");
    }
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(main).toBeFocused();
    const appearance = page.getByRole("radiogroup", { name: "Appearance" });
    const system = appearance.getByRole("radio", { name: "System" });
    const dark = appearance.getByRole("radio", { name: "Dark" });
    await expect(system).toBeChecked();
    await system.press("ArrowLeft");
    await expect(dark).toBeChecked();
    await expect(dark).toBeFocused();
    await expect(dark).toHaveCSS("color-scheme", "dark");
    await dark.press("ArrowRight");
    await expect(system).toBeChecked();
    await system.press("ArrowRight");
    const light = appearance.getByRole("radio", { name: "Light" });
    await expect(light).toBeChecked();
    await expect(light).toHaveCSS("color-scheme", "light");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    expect(await main.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await checkPrivate(async () =>
      page.evaluate(async () => {
        const current = "/api/v1/sessions/current";
        const read = await fetch(current, { headers: { "x-taskimum-action": "reconcile" } });
        if (read.status !== 200 || !read.headers.get("cache-control")?.includes("no-store"))
          return false;
        const data = await read.json();
        if (!data.sessionId || Object.keys(data).sort().join() !== "renewAfter,sessionId,user")
          return false;

        const renew = (mode: string, include: boolean) =>
          fetch(`${current}/renew`, {
            body: JSON.stringify({ mode }),
            headers: {
              "content-type": "application/json",
              ...(include ? { "x-taskimum-action": "renew" } : {}),
            },
            method: "POST",
          });
        if (
          (await renew("renew", false)).status !== 403 ||
          (await renew("extra", true)).status !== 400
        )
          return false;
        for (const mode of ["renew", "cookie-only"]) {
          const response = await renew(mode, true);
          if (response.status !== 200 || Object.keys(await response.json()).join() !== "renewAfter")
            return false;
        }
        return !document.cookie.includes("session_token");
      }),
    );
    const second = await page.context().newPage();
    await second.goto("/settings/security");
    await second.getByRole("heading", { name: "Active sessions" }).waitFor();
    await second.getByRole("button", { name: "Sign out everywhere" }).click();
    await second.getByRole("button", { name: "Cancel" }).click();
    await page.bringToFront();
    await page.getByRole("button", { exact: true, name: "Sign out" }).click();
    await expect(page).toHaveURL(`${baseURL}/sign-in`);
    await second.bringToFront();
    await expect(second).toHaveURL(`${baseURL}/sign-in`);
    await checkPrivate(
      async () =>
        !(await page.context().cookies()).some((cookie) => cookie.name.endsWith("session_token")),
    );
  },
);

test("a missing page offers a way back to projects", async ({ page }) => {
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  const dark = page.getByRole("radio", { name: "Dark" });
  await dark.click();
  await expect(dark).toBeChecked();
  const back = page.getByRole("link", { name: "Back to projects" });
  await expect(back).toHaveAttribute("href", "/");
  await back.press("Enter");
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("the web server keeps diagnostics private", async ({ page }) => {
  for (const path of ["/health/live", "/health/ready", "/version", "/openapi.json"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});

test("a host-only test cookie stays separate from development and Mailpit", async ({
  context,
  baseURL,
}) => {
  if (!baseURL) throw new Error("Expected a browser origin");
  await context.addCookies([{ name: "isolation", url: baseURL, value: "fixture" }]);
  expect(await context.cookies(baseURL)).toHaveLength(1);
  expect(
    await context.cookies(["http://taskimum.localhost:3000", "http://localhost:8025"]),
  ).toEqual([]);
});
