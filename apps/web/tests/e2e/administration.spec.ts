import { expect } from "@playwright/test";
import { authTest } from "./auth-test";
import { browserAccount } from "./browser-account";

authTest("regular users see personal activity and cannot open administration", async ({ page }) => {
  await browserAccount(page);
  await page.goto("/admin/registration");
  await page.getByRole("heading", { name: "All projects" }).waitFor();
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
  await page.goto("/settings/security");
  await expect(page.getByRole("heading", { name: "Recent security activity" })).toBeVisible();
  await expect(page.getByText(/Showing up to 10/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out everywhere" })).toBeEnabled();
});
