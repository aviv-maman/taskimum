import { expect, type JSHandle, type Page } from "@playwright/test";
import type { Result } from "@/lib/api/client";
import type { ListSecurityEventsResponse } from "@/lib/api/generated/types.gen";
import { authTest } from "./auth-test";
import { browserAccount } from "./browser-account";

type ActivityResult = Result<ListSecurityEventsResponse>;
type RetryStream = JSHandle<WritableStreamDefaultWriter<Uint8Array>>;

const failed = { code: "UNAVAILABLE", ok: false, status: 503, wait: 0 } as const;
const empty = {
  data: { events: [], retentionDays: 1 },
  ok: true,
} satisfies ActivityResult;
const updated = {
  data: {
    events: [
      {
        browserFamily: null,
        createdAt: "2026-01-01T00:00:00Z",
        eventType: "session_revoke",
        ipAddress: null,
        osFamily: null,
        outcome: "success",
      },
    ],
    retentionDays: 365,
  },
  ok: true,
} satisfies ActivityResult;

// Keep the real appearance refresh and replace just the streamed activity result.
async function refresh(
  page: Page,
  mode: "Light" | "Dark" | "System",
  result: ActivityResult,
): Promise<void> {
  let replaced = false;
  await page.route(
    page.url(),
    async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace(
        /\{"data":\{"events":\[.*?\],"retentionDays":\d+\},"ok":true\}/,
        () => {
          replaced = true;

          return JSON.stringify(result);
        },
      );
      await route.fulfill({ body, response });
    },
    { times: 1 },
  );
  await page.getByRole("radio", { exact: true, name: mode }).click();
  await expect.poll(() => replaced).toBe(true);
}

// Next.js queues Server Actions. Stream the action response immediately with a
// deferred return value so another refresh can run before the retry settles.
async function startRetry(page: Page): Promise<RetryStream> {
  const stream = await page.evaluateHandle(() => {
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (!new Headers(init?.headers).has("Next-Action")) return original(input, init);
      window.fetch = original;

      return Promise.resolve(
        new Response(readable, { headers: { "content-type": "text/x-component" } }),
      );
    };

    return writable.getWriter();
  });
  const retry = page.getByRole("button", { name: "Try again" });
  await retry.click();
  await stream.evaluate((writer) => writer.write(new TextEncoder().encode('0:{"a":"$@1"}\n')));
  await expect(retry).toHaveAttribute("aria-busy", "true");

  return stream;
}

async function finishRetry(stream: RetryStream, result: ActivityResult): Promise<void> {
  await stream.evaluate(async (writer, value) => {
    await writer.write(new TextEncoder().encode(`1:${JSON.stringify(value)}\n`));
    await writer.close();
    await new Promise(requestAnimationFrame);
  }, result);
  await stream.dispose();
}

authTest.describe("device attribution", () => {
  authTest.use({ userAgent: "Linux Firefox/99 TaskimumSyntheticDevice" });

  authTest(
    "revocation identifies the initiating device and removes only the target",
    async ({ page }) => {
      await browserAccount(page, "devices");
      await page.goto("/settings/security");
      const unknown = page.getByRole("heading", { name: "Unknown device" });
      const target = page.getByRole("heading", { name: "Safari on iOS" });
      await expect(unknown).toBeVisible();
      await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
      await expect(target).toBeVisible();
      await expect(page.getByText("2001:db8::7", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Revoke" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText("End this session on Safari on iOS?");
      await dialog.getByRole("button", { name: "Confirm" }).click();
      await expect(
        page.getByText("Revoked from · Firefox on Linux", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("IP address · 127.0.0.1", { exact: true })).toBeVisible();
      await expect(unknown).toBeVisible();
      await expect(target).toHaveCount(0);
      await expect(page.getByText(/TaskimumSyntheticDevice|2001:db8::7/)).toHaveCount(0);
    },
  );
});

authTest(
  "activity follows refreshes and retries without blocking session management",
  async ({ page }) => {
    await browserAccount(page);
    await page.goto("/settings/security");
    const heading = page.getByRole("heading", { name: "Recent security activity" });
    await expect(heading).toBeVisible();
    const original = await heading.evaluateHandle((node) => node);
    const event = page.getByText("Session revocation · Successful");
    const none = page.getByText("No recent security activity");
    const warning = page.getByText("Couldn’t load security activity.");
    const retry = page.getByRole("button", { name: "Try again" });
    const sessions = page.getByRole("button", { name: "Sign out everywhere" });

    await refresh(page, "Dark", updated);
    await expect(event).toBeVisible();
    await expect(page.getByText("Revoked from · Unknown device", { exact: true })).toBeVisible();
    await expect(page.getByText("IP address · Unavailable", { exact: true })).toBeVisible();
    await expect(page.getByText(/past 365 days/)).toBeVisible();
    await refresh(page, "Light", empty);
    await expect(none).toBeVisible();
    await expect(event).toHaveCount(0);
    await expect(page.getByText(/past 1 day\./)).toBeVisible();
    await refresh(page, "System", failed);
    await expect(warning).toBeVisible();
    await expect(none).toHaveCount(0);
    await expect(sessions).toBeEnabled();

    const attempt = await startRetry(page);
    await expect(sessions).toBeEnabled();
    await finishRetry(attempt, failed);
    await expect(retry).toBeEnabled();
    await expect(warning).toBeVisible();

    // Let the next retry read the current user's actual activity.
    await retry.click();
    await expect(page.getByText(/Showing up to 10/)).toBeVisible();
    await expect(warning).toHaveCount(0);
    await refresh(page, "Dark", updated);
    await expect(event).toBeVisible();
    expect(await original.evaluate((node) => node.isConnected)).toBe(true);
    await original.dispose();
  },
);

for (const newer of ["updated activity", "a new error", "a pending retry"] as const) {
  authTest(`a late activity retry cannot replace ${newer}`, async ({ page }) => {
    await browserAccount(page);
    await page.goto("/settings/security");
    await expect(page.getByRole("heading", { name: "Recent security activity" })).toBeVisible();
    const retry = page.getByRole("button", { name: "Try again" });
    const warning = page.getByText("Couldn’t load security activity.");
    const none = page.getByText("No recent security activity");
    await refresh(page, "Dark", failed);
    await expect(warning).toBeVisible();
    const first = await startRetry(page);

    if (newer === "updated activity") {
      await refresh(page, "Light", updated);
      const event = page.getByText("Session revocation · Successful");
      await expect(event).toBeVisible();
      await finishRetry(first, empty);
      await expect(event).toBeVisible();
      await expect(none).toHaveCount(0);

      return;
    }

    await refresh(page, "Light", failed);
    await expect(retry).toBeEnabled();
    const second = newer === "a pending retry" ? await startRetry(page) : undefined;
    await finishRetry(first, updated);
    await expect(warning).toBeVisible();
    if (second) {
      await expect(retry).toHaveAttribute("aria-busy", "true");
      await finishRetry(second, empty);
      await expect(none).toBeVisible();
      await expect(warning).toHaveCount(0);
    } else {
      await expect(retry).toBeEnabled();
    }
  });
}
