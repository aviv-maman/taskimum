import "server-only";

export function sessionScope(origin: string): {
  readonly httpOnly: true;
  readonly name: "__Host-taskimum.session_token" | "taskimum.session_token";
  readonly path: "/";
  readonly sameSite: "lax";
  readonly secure: boolean;
} {
  const secure = new URL(origin).protocol === "https:";

  return {
    httpOnly: true,
    name: secure ? "__Host-taskimum.session_token" : "taskimum.session_token",
    path: "/",
    sameSite: "lax",
    secure,
  } as const;
}

// Parsed cookie maps can silently collapse multiple occurrences of the same name.
export function sessionCredential(
  header: string | null,
  origin: string,
): string | null | undefined {
  const { name } = sessionScope(origin);
  let value: string | undefined;
  if (!header) return;
  for (const part of header.split(";")) {
    const pair = part.trimStart();
    const equal = pair.indexOf("=");
    const key = equal < 0 ? pair : pair.slice(0, equal);
    if (key.trimEnd() !== name) continue;
    if (key !== name || equal < 0 || value !== undefined) return null;
    value = pair.slice(equal + 1);
  }
  if (value === undefined) return;
  // The last two bits must be zero in a canonical 32-byte base64url value.
  if (value.length !== 43 || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value)) return null;

  return value;
}
