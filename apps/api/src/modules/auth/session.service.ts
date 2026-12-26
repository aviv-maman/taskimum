import { statementFailure } from "../../db/request.ts";
import type { Budget } from "./auth.repository.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { recentEvents } from "./security-events.repository.ts";
import {
  activeSessions,
  connectionId,
  type Device,
  deleteSession,
  discardUndelivered,
  extendSession,
  insertSession,
  lockAccount,
  lockSessions,
  lookupSession,
  recordLogin,
  revokeAccount,
  type SessionDatabase,
  sessionPresent,
} from "./session.repository.ts";
import { newSessionToken } from "./session-cookie.ts";
import { lockIdentity, type SessionContext, SessionRejected } from "./session-guard.ts";

type Identity = {
  kind: "sign-in" | "registered";
  userId: string;
  email: string;
  authVersion: bigint;
};

type User = NonNullable<Awaited<ReturnType<typeof lockAccount>>>;

function metadata(
  { id, email, name, onboardingComplete, owner }: User,
  { sessionId, renewAfter }: { sessionId: string; renewAfter: string | null },
) {
  return { renewAfter, sessionId, user: { email, id, name, onboardingComplete, owner } };
}

export type Revocation = { kind: "current" | "all" } | { kind: "individual"; target: string };

export function createSessionService(db: SessionDatabase) {
  function committed(
    session: { expiresAt: Date; metadata: ReturnType<typeof metadata> },
    token: string,
    budget: Budget,
  ) {
    const { sessionId, user } = session.metadata;
    budget.check();
    return { ...session, discard: () => discardUndelivered(db, user.id, sessionId, budget), token };
  }

  async function authenticate(
    digest: Buffer,
    expectedSessionId: string | undefined,
    budget: Budget,
  ): Promise<SessionContext & { onboardingComplete: boolean; owner: boolean }> {
    try {
      const row = await lookupSession(db, digest, budget);
      if (!row) throw new SessionRejected();
      if (expectedSessionId !== undefined && row.sessionId !== expectedSessionId)
        throw new SessionRejected("SESSION_CHANGED");
      return {
        authVersion: row.authVersion,
        email: row.email,
        onboardingComplete: row.onboardingComplete,
        owner: row.owner,
        sessionId: row.sessionId,
        userId: row.id,
      };
    } catch (error) {
      if (error instanceof SessionRejected) throw error;
      throw new AuthUnavailable(false);
    }
  }

  async function replace(
    original: SessionContext,
    proof: Identity,
    device: Device,
    budget: Budget,
  ) {
    if (
      proof.kind !== "sign-in" ||
      proof.userId !== original.userId ||
      proof.authVersion !== original.authVersion ||
      proof.email !== original.email
    )
      throw new SessionRejected();
    let committing = false;
    try {
      budget.check();
      const token = newSessionToken();
      const result = await db.transaction(
        async (tx) => {
          const { user, stamp } = await lockIdentity(tx, original, budget);
          const session = await insertSession(tx, user.id, token.digest, device, budget, stamp);
          if (!(await deleteSession(tx, user.id, original.sessionId, budget)))
            throw new SessionRejected();
          budget.check();
          committing = true;
          return { expiresAt: new Date(session.expiresAt), metadata: metadata(user, session) };
        },
        { isolationLevel: "read committed" },
      );
      return committed(result, token.value, budget);
    } catch (error) {
      if (error instanceof SessionRejected) throw error;
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  async function current(digest: Buffer, budget: Budget) {
    try {
      const row = await lookupSession(db, digest, budget);
      return row && metadata(row, row);
    } catch {
      throw new AuthUnavailable(false);
    }
  }

  async function signIn(identity: Identity, device: Device, budget: Budget) {
    if (identity.kind !== "sign-in" && identity.kind !== "registered") return;
    let committing = false;
    try {
      budget.check();
      const token = newSessionToken();
      const result = await db.transaction(
        async (tx) => {
          const user = await lockAccount(tx, identity.userId, budget);
          if (
            !user ||
            user.email !== identity.email ||
            user.authVersion !== identity.authVersion ||
            (!user.emailVerified && !user.owner) ||
            (identity.kind === "registered" && user.owner)
          )
            return;
          const session = await insertSession(tx, user.id, token.digest, device, budget);
          await recordLogin(tx, user.id, session.stamp, budget);
          budget.check();
          committing = true;
          return { expiresAt: new Date(session.expiresAt), metadata: metadata(user, session) };
        },
        { isolationLevel: "read committed" },
      );
      return result && committed(result, token.value, budget);
    } catch (error) {
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  async function list(digest: Buffer, budget: Budget) {
    const session = await current(digest, budget);
    if (!session) return;
    try {
      return await activeSessions(db, session.user.id, session.sessionId, budget);
    } catch {
      throw new AuthUnavailable(false);
    }
  }

  async function renew(digest: Buffer, mode: "renew" | "cookie-only", budget: Budget) {
    let committing = false;
    try {
      budget.check();
      const session =
        mode === "cookie-only"
          ? await lookupSession(db, digest, budget)
          : await db.transaction(
              async (tx) => {
                const result = await extendSession(tx, digest, budget);
                budget.check();
                committing = true;
                return result;
              },
              { isolationLevel: "read committed" },
            );
      budget.check();
      return session && { expiresAt: new Date(session.expiresAt), renewAfter: session.renewAfter };
    } catch (error) {
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  async function revoke(digest: Buffer, action: Revocation, budget: Budget) {
    const session = await current(digest, budget);
    if (!session) return;
    const {
      sessionId,
      user: { id: userId },
    } = session;
    const target = action.kind === "individual" ? action.target : sessionId;
    let pid: number | undefined;
    let observation: Promise<boolean | undefined> | undefined;
    let committing = false;
    try {
      const outcome = await db.transaction(
        async (tx) => {
          if (action.kind !== "current") {
            if (!(await lockAccount(tx, userId, budget))) return "invalid";
            const rows = await lockSessions(tx, userId, [sessionId, target], budget);
            if (!rows.some((row) => row.id === sessionId)) return "invalid";
            if (
              action.kind === "individual" &&
              (target === sessionId || !rows.some((row) => row.id === target))
            )
              return "unavailable";
          }
          if (action.kind === "all") await revokeAccount(tx, userId, budget);
          else {
            pid = await connectionId(tx, budget);
            try {
              if (!(await deleteSession(tx, userId, target, budget))) return "absent";
            } catch (error) {
              // Reserve a different connection before rollback returns this one to the pool.
              // Do not delay rollback waiting for the observation.
              observation = sessionPresent(db, pid, userId, target, budget);
              throw error;
            }
          }
          budget.check();
          committing = true;
          return "success";
        },
        { isolationLevel: "read committed" },
      );
      if (outcome === "invalid") return;
      if (outcome === "unavailable") return { outcome: "unavailable" as const, userId };
      return { outcome: "success" as const, userId };
    } catch (error) {
      const aborted = statementFailure(error) === "aborted";
      const present = await (observation ??
        (pid === undefined ? undefined : sessionPresent(db, pid, userId, target, budget)));
      if (present === false) return { outcome: "success" as const, userId };
      if (present && (!committing || aborted)) return { outcome: "failure" as const, userId };
      return { outcome: "unconfirmed" as const, userId };
    }
  }
  async function activity(digest: Buffer, retentionDays: number, budget: Budget) {
    const session = await current(digest, budget);
    if (!session) return;
    try {
      return {
        events: await recentEvents(db, session.user.id, retentionDays, budget),
        retentionDays,
      };
    } catch {
      throw new AuthUnavailable(false);
    }
  }
  return { activity, authenticate, current, list, renew, replace, revoke, signIn };
}
