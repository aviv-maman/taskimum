import { expect, type Page, test } from "@playwright/test";

async function recover(page: Page, global: boolean) {
  const main = page.getByRole("main");
  await expect(main).toHaveCount(1);
  const alert = main.getByRole("alert");
  await expect(alert).toHaveCount(1);
  await expect(
    alert.getByRole("heading", { level: 1, name: "Something went wrong" }),
  ).toBeVisible();
  await expect(alert.getByText("We couldn’t load this page. Please try again.")).toBeVisible();
  await expect(alert.getByRole("heading")).toHaveCSS("font-family", /Figtree/i);
  await expect(alert.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Taskimum" })).toHaveCount(global ? 0 : 1);
  const retry = main.getByRole("button", { name: "Try again" });
  for (let i = 0; i < 12 && !(await retry.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(retry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(main.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(alert).toHaveCount(0);
}

test("page errors keep keyboard recovery outside the alert", async ({ page }) => {
  await page.goto("/sign-in");
  const recovery = page.getByRole("button", { name: "Recover your account" });
  await expect(recovery).toBeVisible();
  // Simulate a rendering failure in the page, including React's render retries.
  await page.evaluate(() => {
    document.createElement = new Proxy(document.createElement, {
      apply(target, receiver, args) {
        if (args[0] === "input") throw new Error("Simulated page failure");
        return Reflect.apply(target, receiver, args);
      },
    });
  });
  await recovery.click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await page.evaluate(() => Reflect.deleteProperty(document, "createElement"));
  await recover(page, false);
});

test("root layout errors offer standalone keyboard recovery", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  // Fail once in the appearance layout effect, above the page error boundary.
  await page.evaluate(() => {
    const root = document.documentElement;
    const set = root.setAttribute.bind(root);
    root.setAttribute = (name, value) => {
      if (name === "data-theme") {
        root.setAttribute = set;
        throw new Error("Simulated layout failure");
      }
      set(name, value);
    };
  });
  await page.getByRole("radio", { name: "Dark" }).click();
  await recover(page, true);
});
