import assert from "node:assert/strict";
// cspell:words EMAXRECIPIENTS addext keyout
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { test } from "@playwright/test";
import { z } from "zod";
import { buildApp } from "../../src/app.ts";
import { readEnv, testSettings } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";
import { registerSignIn } from "../../src/modules/auth/index.ts";
import { smtpSender, transport } from "../../src/modules/auth/smtp.ts";
import { hasDisposableDatabase } from "./disposable.ts";

const env = readEnv(testSettings());
const config = env.smtp;
const message = {
  code: "004209",
  email: "test@example.invalid",
  validUntil: performance.now() + 300_000,
};
const signal = new AbortController().signal;
const inbox = "http://127.0.0.1:8026/api/v1/messages";
const messages = z.object({
  messages: z.array(z.object({ ID: z.string(), To: z.array(z.object({ Address: z.string() })) })),
});
async function list() {
  return messages.parse(await (await fetch(inbox, { signal: AbortSignal.timeout(1000) })).json())
    .messages;
}

async function deliveredCode() {
  const database = createDatabase({ ...env, DATABASE_POOL_MAX: 1 });
  const pool = database.db.$client;
  const app = buildApp(env);
  try {
    await database.initialize();
    if (!(await hasDisposableDatabase(pool))) return;
    const email = `${randomUUID()}@example.invalid`;
    await pool`insert into users(email,name) values(${email},'Synthetic')`;
    registerSignIn(app, database.db, env, () => false);
    const headers = { origin: env.APP_URL };
    const start = performance.now();
    const issued = await app.inject({
      headers,
      method: "POST",
      payload: { email },
      url: "/api/v1/auth/sign-in-codes",
    });
    assert.equal(issued.statusCode, 202);
    assert(!issued.body.includes(email));
    const accepted = performance.now() - start;
    let entry: { ID: string } | undefined;
    for (let i = 0; i < 100; i++) {
      entry = (await list()).find((item) => item.To[0]?.Address === email);
      if (entry) break;
      await delay(20);
    }
    assert(entry);
    const observed = performance.now() - start;
    const body = await (await fetch(`http://127.0.0.1:8026/api/v1/message/${entry.ID}`)).json();
    const code = /\b[0-9]{6}\b/.exec(z.object({ Text: z.string() }).parse(body).Text)?.[0];
    assert(code);
    for (const status of [503, 400]) {
      const response: typeof issued = await app.inject({
        headers,
        method: "POST",
        payload: { code, email },
        url: "/api/v1/auth/sessions",
      });
      assert.equal(response.statusCode, status);
      assert(!response.body.includes(email) && !response.headers["set-cookie"]);
    }
    process.stdout.write(
      `Isolated HTTP acceptance ${accepted.toFixed(1)} ms, observed inbox ${observed.toFixed(1)} ms.\n`,
    );
  } finally {
    await app.close();
    await database.close();
  }
}
async function withMailpit(args: string[], check: () => Promise<void>) {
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
    await check();
  } finally {
    child.kill();
    await exited;
  }
}

test("Mailpit requires valid certificates for implicit TLS and STARTTLS", async () => {
  const temp = mkdtempSync(join(tmpdir(), "taskimum-mail-"));
  const cert = join(temp, "cert.pem");
  const key = join(temp, "key.pem");
  const openssl =
    process.platform === "win32" ? "C:/Program Files/Git/usr/bin/openssl.exe" : "openssl";
  try {
    execFileSync(
      openssl,
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost",
        "-keyout",
        key,
        "-out",
        cert,
      ],
      { stdio: "ignore", windowsHide: true },
    );
    for (const secure of [false, true]) {
      await withMailpit(
        [
          "--smtp-tls-cert",
          cert,
          "--smtp-tls-key",
          key,
          secure ? "--smtp-require-tls" : "--smtp-require-starttls",
        ],
        async () => {
          const settings = { ...config, requireTLS: !secure, secure };
          assert.equal(
            await smtpSender({ ...settings, tls: { servername: "localhost" } })(message, signal),
            "failed",
          );
          const tls = { ca: readFileSync(cert), servername: "localhost" };
          assert.equal(await smtpSender({ ...settings, tls })(message, signal), "accepted");
          const wrong = { ...tls, servername: "invalid.example" };
          assert.equal(await smtpSender({ ...settings, tls: wrong })(message, signal), "failed");
          assert.equal((await list()).length, 1);
        },
      );
    }
  } finally {
    rmSync(temp, { force: true, recursive: true });
  }
});

test("verified Mailpit captures a single matching header and envelope recipient", async () => {
  await withMailpit([], async () => {
    const send = smtpSender(config);
    for (const extra of [
      { headers: {} },
      { attachments: [] },
      { cc: message.email },
      { email: [message.email, message.email] },
      { email: "a@example.invalid, b@example.invalid" },
      { email: "x@example.invalid\r\nBcc: test@example.invalid" },
    ]) {
      const malformed = { ...message, ...extra };
      assert.equal(await send(malformed, signal), "not_attempted");
    }
    await assert.rejects(
      transport(config).sendMail({
        from: config.from,
        text: "Synthetic",
        to: ["a@example.invalid", "b@example.invalid"],
      }),
      { code: "EMAXRECIPIENTS" },
    );
    const latencies: number[] = [];
    const arrivals: number[] = [];
    for (let n = 0; n < 20; n++) {
      const start = performance.now();
      assert.equal(await send(message, signal), "accepted");
      latencies.push(performance.now() - start);
      assert.equal((await list()).length, n + 1);
      arrivals.push(performance.now() - start);
    }
    const captured = await list();
    assert.equal(captured.length, 20);
    assert(captured.every((item) => item.To.length === 1 && item.To[0]?.Address === message.email));
    const first = captured[0];
    assert(first);
    const body = await (await fetch(`http://127.0.0.1:8026/api/v1/message/${first.ID}`)).json();
    assert(z.object({ Text: z.string() }).parse(body).Text.includes(message.code));
    await deliveredCode();
    latencies.sort((a, b) => a - b);
    arrivals.sort((a, b) => a - b);
    process.stdout.write(
      `Local inbox observation ms (median/p90/p95): ${[9, 17, 18].map((i) => arrivals[i]?.toFixed(1)).join("/")}\n`,
    );
    process.stdout.write(
      `Local SMTP acceptance ms (median/p90/p95): ${[9, 17, 18].map((i) => latencies[i]?.toFixed(1)).join("/")}\n`,
    );
  });
});

async function smtpAttempt(
  mode: "cancel" | "reject" | "tls" | "lost" | "connect" | "greeting" | "upgrade" | "socket",
) {
  let attempts = 0;
  let receivedBody = false;
  const connected = Promise.withResolvers<void>();
  const server = createServer((socket) => {
    attempts++;
    connected.resolve();
    socket.on("error", () => socket.destroy());
    if (mode === "cancel" || mode === "greeting" || mode === "connect") {
      socket.resume();
      return;
    }
    socket.write("220 localhost ready\r\n");
    let data = "";
    let body = false;
    socket.on("data", (chunk) => {
      data += chunk.toString();
      if (body) {
        if (data.includes("\r\n.\r\n")) {
          receivedBody = true;
          if (mode !== "socket") socket.destroy();
        }
        return;
      }
      if (!data.endsWith("\r\n")) return;
      if (data.startsWith("RCPT") && mode === "reject") socket.write("550 refused\r\n");
      else if (data.startsWith("STARTTLS")) {
        if (mode === "upgrade") {
          socket.removeAllListeners("data");
          socket.write("220 start TLS\r\n");
        } else socket.write("502 unavailable\r\n");
      } else if (data.startsWith("DATA")) {
        body = true;
        socket.write("354 go ahead\r\n");
      } else socket.write("250 localhost\r\n");
      data = "";
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  try {
    const controller = new AbortController();
    const send = smtpSender({
      ...config,
      port: address.port,
      requireTLS: mode === "tls" || mode === "upgrade",
      secure: mode === "connect",
      tls: { servername: "localhost" },
    });
    const pending = send(message, controller.signal);
    await connected.promise;
    if (mode === "cancel") controller.abort();
    const outcome = await pending;
    assert.equal(attempts, 1);
    assert.equal(receivedBody, mode === "socket" || mode === "lost");
    return outcome;
  } finally {
    server.close();
  }
}

test("SMTP cancellation, refusal, missing STARTTLS and missing final reply do not retry", async () => {
  assert.equal(await smtpAttempt("cancel"), "unconfirmed");
  assert.equal(await smtpAttempt("reject"), "rejected");
  assert(["failed", "rejected"].includes(await smtpAttempt("tls")));
  assert.equal(await smtpAttempt("lost"), "unconfirmed");
});

test("SMTP setup timeouts fail but a timeout awaiting final acceptance remains unconfirmed", async () => {
  const [connect, greeting, upgrade, socket] = await Promise.all([
    smtpAttempt("connect"),
    smtpAttempt("greeting"),
    smtpAttempt("upgrade"),
    smtpAttempt("socket"),
  ]);
  assert.deepEqual(
    { connect, greeting, socket, upgrade },
    {
      connect: "failed",
      greeting: "failed",
      socket: "unconfirmed",
      upgrade: "failed",
    },
  );
});
