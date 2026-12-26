import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { type ApiEnv, EnvironmentError } from "../../config/env.ts";
import { requestBudget, statementFailure } from "../../db/request.ts";
import { createPersonalWorkspace, isSlugCollision } from "../workspaces/index.ts";
import type { Budget } from "./auth.repository.ts";
import { emailAddress } from "./auth.schemas.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { accountKey } from "./otp.ts";
import { registrationAvailable, registrationStore } from "./registration.repository.ts";
import type { SessionDatabase } from "./session.repository.ts";

export type RegistrationService = {
  available: (budget: Budget) => Promise<boolean>;
  register: (
    proof: Proof,
    timeZone: string | undefined,
    budget: Budget,
  ) => Promise<
    { authVersion: bigint; userId: string; email: string; kind: "registered" } | undefined
  >;
};

type Warn = (message: "Workspace slug collision" | "Initial owner setting ignored") => void;

export async function initializeOwner(
  db: PostgresJsDatabase,
  env: ApiEnv,
  warn: Warn,
): Promise<void> {
  const budget = requestBudget(new AbortController().signal, 0);
  try {
    const changed = await db.transaction(
      async (tx) => {
        const store = registrationStore(tx, budget);
        const existing = await store.setupState();
        const supplied = emailAddress.safeParse(env.INITIAL_OWNER_EMAIL);
        if (existing) {
          if (!existing.email || !existing.workspace) throw new Error("Incomplete owner setup");

          return env.INITIAL_OWNER_EMAIL !== undefined && supplied.data !== existing.email;
        }
        if (!supplied.success)
          throw new EnvironmentError("A valid INITIAL_OWNER_EMAIL is required for initial setup");
        const key = accountKey(env.OTP_RATE_LIMIT_SECRET, "email", supplied.data);
        await store.clearMarker(key);
        const owner = await store.insertOwner(supplied.data);
        if (!owner) throw new EnvironmentError("INITIAL_OWNER_EMAIL is unavailable");
        await createPersonalWorkspace(tx, owner.userId, undefined, budget);
        await store.saveOwner(owner.userId, env.INITIAL_REGISTRATION_MODE);
        budget.check();

        return false;
      },
      { isolationLevel: "read committed" },
    );
    if (changed) warn("Initial owner setting ignored");
  } catch (error) {
    if (isSlugCollision(error)) warn("Workspace slug collision");
    if (error instanceof EnvironmentError) throw error;
    throw new EnvironmentError("Initial owner setup failed");
  }
}

type Proof = { kind: "registration"; email: string; verificationId: string };

export function createRegistrationService(
  db: SessionDatabase,
  secret: Buffer,
  warn: Warn,
): RegistrationService {
  async function available(budget: Budget): Promise<boolean> {
    try {
      budget.check();
      const open = await registrationAvailable(db);
      budget.check();

      return open;
    } catch {
      throw new AuthUnavailable(false);
    }
  }

  async function register(
    proof: Proof,
    timeZone: string | undefined,
    budget: Budget,
  ): Promise<
    { authVersion: bigint; userId: string; email: string; kind: "registered" } | undefined
  > {
    const key = accountKey(secret, "email", proof.email);
    let pending: { userId: string; workspaceId: string; pid: number } | undefined;
    try {
      budget.check();

      return await db.transaction(
        async (tx) => {
          const store = registrationStore(tx, budget);
          const user = await store.register(key, proof.verificationId, proof.email);
          if (!user) return;
          const workspace = await createPersonalWorkspace(tx, user.userId, timeZone, budget);
          await store.clearMarker(key);
          budget.check();
          pending = { userId: user.userId, ...workspace };

          return { ...user, email: proof.email, kind: "registered" as const };
        },
        { isolationLevel: "read committed" },
      );
    } catch (error) {
      if (isSlugCollision(error)) {
        warn("Workspace slug collision");
        throw new AuthUnavailable(false);
      }
      if (!pending || statementFailure(error) === "aborted") throw new AuthUnavailable(false);
      const pool = db.$client;
      // Observing both rows cannot authorize sign-in after losing the COMMIT reply.
      await budget.reconcile(
        pool,
        pending.pid,
        pool`select 1 from users u
        join workspaces w on w.owner_user_id=u.id
        where u.id=${pending.userId} and w.id=${pending.workspaceId}`,
      );
      throw new AuthUnavailable(true);
    }
  }

  return { available, register };
}
