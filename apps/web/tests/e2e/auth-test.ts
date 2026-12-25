import { test as base, type Locator } from "@playwright/test";

// Keep the snapshot setting in a dedicated worker, including during context teardown.
export const authTest = base.extend<object, { privateDiagnostics: undefined }>({
  privateDiagnostics: [
    async ({ browserName: _browserName }, use) => {
      process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
      await use(undefined);
    },
    { auto: true, scope: "worker" },
  ],
  screenshot: "off",
  trace: "off",
  video: "off",
});

// Playwright includes fill and keyboard arguments in HTML report step titles.
export async function fillPrivate(field: Locator, value: string) {
  await field.focus();
  await field.evaluate((input, text) => {
    if (!(input instanceof HTMLInputElement) || input.disabled || input.readOnly)
      throw new Error("Expected an editable credential input");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setValue) throw new Error("Missing input setter");
    setValue.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

// Never pass credentials to matchers or attach the original exception.
export async function checkPrivate(check: () => Promise<boolean>) {
  if (
    !(await Promise.resolve()
      .then(check)
      .catch(() => false))
  )
    throw new Error("Authentication check failed");
}
