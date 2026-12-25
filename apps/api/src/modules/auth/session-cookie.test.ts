import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "@playwright/test";
import { issueCookie, newSessionToken, readSessionCookie, removeCookie } from "./session-cookie.ts";

const local = "http://test.taskimum.localhost:3100";
const secure = "https://example.test";
const key = "taskimum.session_token";
const token = "A".repeat(43);

test("session credentials hash the original 32 bytes and require canonical encoding", () => {
  const first = newSessionToken();
  assert(first.value !== newSessionToken().value);
  assert(first.value.length === 43 && first.digest.length === 32);
  const bytes = Buffer.from(first.value, "base64url");
  assert(bytes.length === 32 && createHash("sha256").update(bytes).digest().equals(first.digest));
  const parsed = readSessionCookie(local, `${key}=${first.value}`);
  assert(parsed?.digest.equals(first.digest));
  for (const value of [
    "",
    token.slice(1),
    `${token}=`,
    `${token.slice(1)}B`,
    `+${token.slice(1)}`,
    `/${token.slice(1)}`,
    `%41${token.slice(1)}`,
    `${token} `,
    `"${token}"`,
    "x".repeat(1000),
  ]) {
    assert(readSessionCookie(local, `${key}=${value}`) === null);
  }
});

test("duplicate session cookies are invalid even when identical", () => {
  const pair = `${key}=${token}`;
  assert(readSessionCookie(secure, pair) === undefined);
  assert(readSessionCookie(local, `x=y; x=z; ${pair}`)?.value === token);
  for (const other of [pair, `${key}=${newSessionToken().value}`, key, `${key} =`, `${key}=`]) {
    for (const fields of [
      [pair, other],
      [other, pair],
    ]) {
      assert(readSessionCookie(local, fields.join("; ")) === null);
    }
  }
});

test("issue and removal use the same host-only scope and whole-second deadlines", () => {
  for (const origin of [local, secure]) {
    const deadline = new Date("2030-01-01T00:00:00.999Z");
    const issued = issueCookie(origin, token, deadline);
    const removed = removeCookie(origin);
    for (const cookie of [issued, removed]) {
      assert(cookie.startsWith(`${(origin === secure ? "__Host-" : "") + key}=`));
      assert(cookie.includes("; Secure") === (origin === secure));
      assert(
        cookie.includes("; HttpOnly") &&
          cookie.includes("; SameSite=Lax") &&
          cookie.includes("; Path=/"),
      );
      assert(!/Domain|Partitioned/.test(cookie));
    }
    assert(issued.includes(deadline.toUTCString()) && !issued.includes("Max-Age"));
    assert(removed.includes("=;") && removed.includes("Max-Age=0"));
  }
});
