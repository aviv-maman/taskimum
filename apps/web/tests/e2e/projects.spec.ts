import { expect, test } from "@playwright/test";

test("projects load on the test origin and appearance follows the keyboard", async ({
  page,
  baseURL,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(`${baseURL}/`);
  await expect(page.getByRole("heading", { name: "All projects" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("a missing page offers a way back to projects", async ({ page }) => {
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to projects" }).click();
  await expect(page.getByRole("heading", { name: "All projects" })).toBeVisible();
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
