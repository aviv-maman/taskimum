import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { checkPrivate, fillPrivate } from "./auth-test";

export async function latestMessage(email: string) {
  const response = await fetch("http://127.0.0.1:8026/api/v1/messages");
  const list = z
    .object({
      messages: z.array(
        z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })) }),
      ),
    })
    .safeParse(await response.json());
  return list.success ? list.data.messages.find((m) => m.To[0]?.Address === email)?.ID : undefined;
}

export async function inboxCode(email: string, previousMessage?: string) {
  for (let i = 0; i < 40; i++) {
    const id = await latestMessage(email);
    if (id && id !== previousMessage) {
      const text = z
        .object({ Text: z.string() })
        .safeParse(await (await fetch(`http://127.0.0.1:8026/api/v1/message/${id}`)).json());
      const code = text.success ? /\b[0-9]{6}\b/.exec(text.data.Text)?.[0] : undefined;
      if (code) return code;
    }
    await delay(100);
  }
  throw new Error("Expected an isolated verification message");
}

export async function waitForDeliverySlot() {
  // Give real SMTP reservations time to expire between browser projects.
  const inbox = z
    .object({ messages: z.array(z.object({ Created: z.string() })) })
    .safeParse(await (await fetch("http://127.0.0.1:8026/api/v1/messages")).json());
  if (inbox.success) {
    const recent = inbox.data.messages
      .map((m) => Date.parse(m.Created))
      .filter((time) => time > Date.now() - 20000);
    if (recent.length >= 4) await delay(Math.max(0, Math.max(...recent) + 20100 - Date.now()));
  }
}

export async function beginRegistration(page: Page, path = "/sign-in") {
  await waitForDeliverySlot();
  const email = `${randomUUID()}@example.invalid`;
  await page.goto(path);
  await page.getByRole("button", { exact: true, name: "Create an account" }).click();
  await fillPrivate(page.getByRole("textbox", { name: "Email address" }), email);
  await page.getByRole("button", { name: "Send verification code" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor({ timeout: 5000 });
  return email;
}

export async function register(page: Page, target?: "/settings/profile" | "/settings/security") {
  const email = await beginRegistration(page, target);
  const code = await inboxCode(email);
  await fillPrivate(page.getByRole("textbox", { name: "Verification code" }), code);
  await page.getByRole("button", { exact: true, name: "Create account" }).click();
  await page.getByRole("heading", { name: "Set up your account" }).waitFor();
  const name = page.getByRole("textbox", { name: "Display name" });
  await expect(name).toBeEditable();
  await fillPrivate(name, "Synthetic");
  await page.getByRole("button", { exact: true, name: "Continue" }).click();
  await page.getByRole("button", { exact: true, name: "Generate codes" }).click();
  let first = "";
  await checkPrivate(async () => {
    const codes = page.getByRole("textbox", { name: "Recovery codes" });
    await codes.waitFor();
    await page.getByRole("button", { name: "Copy codes" }).focus();
    await page.keyboard.press("Shift+Tab");
    const selected = await codes.evaluate(async (field) => {
      await new Promise(requestAnimationFrame);
      return (
        field instanceof HTMLTextAreaElement &&
        field === document.activeElement &&
        field.readOnly &&
        !field.spellcheck &&
        field.autocomplete === "off" &&
        field.selectionStart === 0 &&
        field.selectionEnd === field.value.length &&
        document.documentElement.scrollWidth <= document.documentElement.clientWidth
      );
    });
    const value = await codes.inputValue();
    first = value.slice(0, 39);
    return (
      selected &&
      value.split("\n").length === 10 &&
      value.split("\n").every((line) => /^[0-9A-F]{4}(?:-[0-9A-F]{4}){7}$/.test(line))
    );
  });
  await page.getByRole("button", { name: "I've saved my codes" }).click();
  await page
    .getByRole("heading", {
      name:
        target === "/settings/profile"
          ? "Profile"
          : target === "/settings/security"
            ? "Active sessions"
            : "All projects",
    })
    .waitFor();
  return { email, first };
}
