import { createHash, randomBytes } from "node:crypto";
import { stringifySetCookie } from "cookie";

function scope(origin: string) {
  const secure = new URL(origin).protocol === "https:";
  return {
    httpOnly: true,
    name: secure ? "__Host-taskimum.session_token" : "taskimum.session_token",
    path: "/",
    sameSite: "lax",
    secure,
  } as const;
}

function sessionToken(bytes: Buffer) {
  return {
    digest: createHash("sha256").update(bytes).digest(),
    value: bytes.toString("base64url"),
  };
}

export function newSessionToken() {
  return sessionToken(randomBytes(32));
}

// Undefined means absent. A malformed or ambiguous cookie must never become anonymous input.
export function readSessionCookie(origin: string, header: string | undefined) {
  if (!header) return;
  const { name } = scope(origin);
  let value: string | undefined;
  for (const part of header.split(";")) {
    const pair = part.trimStart();
    const equal = pair.indexOf("=");
    const key = equal < 0 ? pair : pair.slice(0, equal);
    if (key.trimEnd() !== name) continue;
    if (key !== name || equal < 0 || value !== undefined) return null;
    value = pair.slice(equal + 1);
  }
  if (value === undefined) return;
  // The final sextet of a 32-byte token has two unused bits.
  // cspell:ignore AEIMQU Ycgkosw
  if (value.length !== 43 || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value)) return null;
  const bytes = Buffer.from(value, "base64url");
  if (bytes.length !== 32 || bytes.toString("base64url") !== value) return null;
  return sessionToken(bytes);
}

export function issueCookie(origin: string, value: string, deadline: Date) {
  return stringifySetCookie({ ...scope(origin), expires: deadline, value });
}

export function removeCookie(origin: string) {
  return stringifySetCookie({ ...scope(origin), maxAge: 0, value: "" });
}
