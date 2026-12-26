import type { Budget } from "./auth.repository.ts";
import { type Account, lockAccount, lockSessions } from "./session.repository.ts";

export type SessionContext = Readonly<{
  userId: string;
  sessionId: string;
  email: string;
  authVersion: bigint;
}>;

export class SessionRejected extends Error {
  readonly code: "UNAUTHORIZED" | "SESSION_CHANGED" | "REAUTHENTICATION_REQUIRED" | "FORBIDDEN";
  constructor(code: SessionRejected["code"] = "UNAUTHORIZED") {
    super("Session rejected");
    this.code = code;
  }
}

export async function lockIdentity(
  tx: Parameters<Budget["beforeStatement"]>[0],
  original: SessionContext,
  budget: Budget,
): Promise<{
  fresh: boolean;
  stamp: string;
  user: Account;
}> {
  const user = await lockAccount(tx, original.userId, budget);
  if (
    !user?.emailVerified ||
    user.email !== original.email ||
    user.authVersion !== original.authVersion
  )
    throw new SessionRejected();
  const [row] = await lockSessions(tx, user.id, [original.sessionId], budget);
  if (!row) throw new SessionRejected();

  return { fresh: row.fresh, stamp: row.stamp, user };
}

export function requireFresh(fresh: boolean): void {
  if (!fresh) throw new SessionRejected("REAUTHENTICATION_REQUIRED");
}
