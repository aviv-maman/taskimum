import { expect, type Page, test } from "@playwright/test";

const cookie = "taskimum.appearance";

const mode = (page: Page, name: string) => page.getByRole("radio", { exact: true, name });

const preference = async (page: Page) =>
  (await page.context().cookies()).find((item) => item.name === cookie);

test("appearance is present before hydration, persists on 404s and clears for System", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { httpOnly: true, name: cookie, url: baseURL ?? "", value: "invalid" },
  ]);
  await page.goto("/sign-in");
  const html = page.locator("html");
  await expect(mode(page, "System")).toBeChecked();
  await expect(html).not.toHaveAttribute("data-theme", /.+/);
  await mode(page, "Dark").click();
  await expect.poll(async () => (await preference(page))?.value).toBe("dark");
  const stored = await preference(page);
  expect(stored).toMatchObject({ httpOnly: true, path: "/", sameSite: "Lax", secure: false });
  expect(Math.abs((stored?.expires ?? 0) - Date.now() / 1000 - 31536000)).toBeLessThan(60);
  await expect(html).toHaveAttribute("data-theme", "dark");
  const response = await page.reload();
  expect(await response?.text()).toMatch(/<html[^>]*data-theme="dark"/);
  await expect(mode(page, "Dark")).toBeChecked();
  const other = await context.newPage();
  await other.goto("/unknown-appearance-page");
  await expect(mode(other, "Dark")).toBeChecked();
  await mode(other, "System").click();
  await expect.poll(() => preference(page)).toBeUndefined();
  await expect(mode(page, "Dark")).toBeChecked();
  await page.reload();
  await expect(mode(page, "System")).toBeChecked();
  await expect(html).not.toHaveAttribute("data-theme", /.+/);
  const brand = page.getByRole("banner").getByRole("link", { name: "Taskimum" });

  const color = () => brand.evaluate((element) => getComputedStyle(element).color);
  const light = await color();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(color).not.toBe(light);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(color).toBe(light);
});

test("appearance serializes saves and retains only the latest pending selection", async ({
  page,
}) => {
  await page.goto("/sign-in");
  const release = Promise.withResolvers<void>();
  let calls = 0;
  await page.route("**/sign-in", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (++calls === 1) await release.promise;
    await route.continue();
  });
  await mode(page, "System").press("ArrowRight");
  try {
    await expect.poll(() => calls).toBe(1);
    await mode(page, "Dark").click();
    await expect(mode(page, "Dark")).toBeChecked();
    await mode(page, "System").click();
    await expect(mode(page, "System")).toBeChecked();
    expect(calls).toBe(1);
  } finally {
    release.resolve();
  }
  await expect.poll(() => calls).toBe(2);
  await expect.poll(() => preference(page)).toBeUndefined();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
  await page.reload();
  await expect(mode(page, "System")).toBeChecked();
  expect(calls).toBe(2);
});

test("an appearance save failure warns once and keeps the selection and draft", async ({
  page,
}) => {
  await page.goto("/sign-in");
  const email = page.getByRole("textbox", { name: "Email address" });
  await email.fill("draft");
  let calls = 0;
  await page.route("**/sign-in", async (route) => {
    calls++;
    await route.fulfill({ body: "Unavailable", status: 503 });
  });
  await mode(page, "System").press("ArrowRight");
  await expect(
    page.getByRole("status").filter({ hasText: "Your appearance has changed" }),
  ).toBeVisible();
  await expect(mode(page, "Light")).toBeChecked();
  await expect(mode(page, "Light")).toBeFocused();
  await expect(email).toHaveValue("draft");
  await page.setViewportSize({ height: 640, width: 320 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "20px";
  });
  const warning = page.getByText(/Your appearance has changed/);
  await expect(warning).toBeInViewport();
  expect(
    await warning.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(calls).toBe(1);
});

test("silent rejection keeps the new appearance without a retry or warning", async ({
  page,
  request,
}) => {
  await page.goto("/sign-in");
  let calls = 0;
  await page.route("**/sign-in", async (route) => {
    calls++;
    const response = await request.fetch(route.request());
    const headers = response.headers();
    delete headers["set-cookie"];
    await route.fulfill({ headers, response });
  });
  const complete = page.waitForResponse((response) => response.request().method() === "POST");
  await mode(page, "Dark").click();
  await (await complete).finished();
  await expect(mode(page, "Dark")).toBeChecked();
  await expect(page.getByText(/Your appearance has changed/)).toHaveCount(0);
  expect(await preference(page)).toBeUndefined();
  expect(calls).toBe(1);
});
