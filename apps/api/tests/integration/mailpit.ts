import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const inbox = "http://127.0.0.1:8026/api/v1/messages";
const messages = z.object({
  messages: z.array(z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })) })),
});

export async function list() {
  return messages.parse(await (await fetch(inbox, { signal: AbortSignal.timeout(1000) })).json())
    .messages;
}

export async function startMailpit(args: string[]) {
  const exe =
    process.env.MAILPIT_BIN ??
    fileURLToPath(new URL("../../.tmp-review/mailpit-1.35.1/mailpit.exe", import.meta.url));
  const child = spawn(exe, ["--listen", "127.0.0.1:8026", "--smtp", "127.0.0.1:1026", ...args], {
    env: {
      ...(process.platform === "win32"
        ? { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP }
        : {}),
      MP_DISABLE_VERSION_CHECK: "true",
    },
    stdio: "ignore",
    windowsHide: true,
  });
  const exited = new Promise<void>((resolve) => {
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
  });

  async function close() {
    child.kill();
    await exited;
  }
  try {
    for (let i = 0; i < 50; i++) {
      if (child.exitCode !== null || !child.pid) assert.fail("Could not start private Mailpit");
      try {
        await list();
        break;
      } catch {
        await delay(100);
      }
    }
    await delay(100);
    assert(child.pid && child.exitCode === null && (await list()).length === 0);
    return close;
  } catch (error) {
    await close();
    throw error;
  }
}

export default function browserInbox() {
  return startMailpit([]);
}
