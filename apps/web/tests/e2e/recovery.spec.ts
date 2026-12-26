import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { authTest, checkPrivate, fillPrivate } from "./auth-test";
import { inboxCode, register } from "./registration";

// Runs in the browser. Only the boolean result crosses into Playwright diagnostics.
function trackDownloadUrls() {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  const pending = new Set<string>();
  let created = false;
  URL.createObjectURL = (blob) => {
    const url = create.call(URL, blob);
    if (blob instanceof Blob && blob.type === "text/plain") {
      created = true;
      pending.add(url);
    }

    return url;
  };
  URL.revokeObjectURL = (url) => {
    revoke.call(URL, url);
    pending.delete(url);
  };

  return {
    released: () => created && pending.size === 0,
    restore: () => {
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    },
  };
}

async function checkCopyFeedback(page: Page, message: string): Promise<void> {
  await checkPrivate(async () => {
    const copy = page.getByRole("button", { exact: true, name: "Copy codes" });
    const statuses = page.getByRole("status");
    await statuses.filter({ hasText: message }).waitFor();
    const singleResult = await statuses.evaluateAll((nodes, expected) => {
      const messages = nodes.map((node) => node.textContent).filter(Boolean);

      return messages.length === 1 && messages[0] === expected;
    }, message);

    return (
      singleResult &&
      (await copy.count()) === 1 &&
      (await page
        .getByRole("tooltip")
        .evaluateAll((nodes) => nodes.every((node) => node.textContent === "Copy codes")))
    );
  });
}

async function downloadMatchesCodes(page: Page): Promise<boolean> {
  const codes = page.getByRole("textbox", { name: "Recovery codes" });
  await codes.focus();
  await page.waitForFunction(() => {
    const field = document.activeElement;

    return (
      field instanceof HTMLTextAreaElement &&
      field.selectionStart === 0 &&
      field.selectionEnd === field.value.length
    );
  });
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download codes" }).click();
  const download = await pending;
  try {
    const stream = await download.createReadStream();
    let text = "";
    for await (const chunk of stream) text += chunk;

    return (
      download.suggestedFilename() === "taskimum-recovery-codes.txt" &&
      text === (await codes.inputValue()) &&
      (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    );
  } finally {
    await download.delete();
  }
}

authTest(
  "recovery requires re-entry, replaces every code and returns to sign-in",
  async ({ page }) => {
    const { email, first } = await register(page);
    await page.getByRole("button", { exact: true, name: "Sign out" }).click();
    await page.getByRole("button", { name: "Recover your account" }).click();
    const replacement = `${randomUUID()}@example.invalid`;
    const saved = page.getByRole("textbox", { name: "Saved recovery code" });
    await fillPrivate(page.getByRole("textbox", { name: "Original email address" }), email);
    await fillPrivate(page.getByRole("textbox", { name: "New email address" }), replacement);
    await fillPrivate(saved, first);
    await page.getByRole("button", { name: "Send verification code" }).click();
    const field = page.getByRole("textbox", { name: "Code sent to your new email" });
    await field.waitFor();
    await checkPrivate(async () => (await saved.inputValue()) === "");
    await fillPrivate(saved, first);
    const code = await inboxCode(replacement);
    await fillPrivate(
      field,
      code.replace(/^./, (digit) => (digit === "0" ? "1" : "0")),
    );
    await page.getByRole("button", { exact: true, name: "Confirm" }).click();
    await page.getByText(/We couldn't verify your recovery details/).waitFor();
    await expect(field).not.toHaveAttribute("aria-invalid");
    await expect(field).toHaveAccessibleDescription("");
    await fillPrivate(saved, first);
    await fillPrivate(field, code);
    await page.getByRole("button", { exact: true, name: "Confirm" }).click();
    await checkPrivate(async () => {
      const codes = await page.getByRole("textbox", { name: "Recovery codes" }).inputValue();
      return !codes.includes(first) && codes.split("\n").length === 10;
    });
    await page.setViewportSize({ height: 640, width: 320 });
    const clipboard = await page.evaluateHandle(() => {
      document.documentElement.style.fontSize = "20px";
      let copied = false;
      let legacyCopy = false;
      // Trap a legacy fallback without ever executing a browser command.
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: (name: string) => {
          if (name.toLowerCase() === "copy") legacyCopy = true;

          return false;
        },
      });
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            if (!copied && text === document.querySelector("textarea")?.value) {
              copied = true;
              return;
            }
            throw new DOMException("Denied", "NotAllowedError");
          },
        },
      });

      return () => legacyCopy;
    });
    const copy = page.getByRole("button", { exact: true, name: "Copy codes" });
    await copy.press("Enter");
    await checkCopyFeedback(page, "Codes copied");
    await expect(copy).toBeFocused();
    await copy.press("Space");
    const failure = "We couldn't copy your recovery codes. Select and copy them manually.";
    await checkCopyFeedback(page, failure);
    await expect(copy).toBeFocused();
    expect(await clipboard.evaluate((usedLegacyCopy) => usedLegacyCopy())).toBe(false);
    await clipboard.dispose();
    const urls = await page.evaluateHandle(trackDownloadUrls);
    try {
      await checkPrivate(() => downloadMatchesCodes(page));
      await expect.poll(() => urls.evaluate((tracker) => tracker.released())).toBe(true);
      await checkCopyFeedback(page, failure);
    } finally {
      await urls.evaluate((tracker) => tracker.restore());
      await urls.dispose();
    }
    await page.getByRole("button", { name: "I've saved my codes" }).click();
    await page.getByRole("heading", { exact: true, name: "Sign in" }).waitFor();
    await checkPrivate(
      async () => (await page.getByRole("button", { name: "Create an account" }).count()) === 0,
    );
  },
);
