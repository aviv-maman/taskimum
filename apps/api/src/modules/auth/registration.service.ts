import { randomBytes } from "node:crypto";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { type ApiEnv, EnvironmentError } from "../../config/env.ts";
import { requestBudget, statementFailure } from "../../db/request.ts";
import type { Budget } from "./auth.repository.ts";
import { emailAddress } from "./auth.schemas.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { accountKey } from "./otp.ts";
import { registrationAvailable, registrationStore } from "./registration.repository.ts";

function slug() {
  return `ws-${randomBytes(12).toString("hex")}`;
}

function workspaceZone(value: string | undefined) {
  if (!value || /^[+-]/.test(value)) return "UTC";
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}

export async function initializeOwner(db: PostgresJsDatabase, env: ApiEnv, warn: () => void) {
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
        const owner = await store.insertUser(supplied.data, false);
        if (!owner) throw new EnvironmentError("INITIAL_OWNER_EMAIL is unavailable");
        await store.insertWorkspace(owner.userId, slug(), "UTC");
        await store.saveOwner(owner.userId, env.INITIAL_REGISTRATION_MODE);
        budget.check();
        return false;
      },
      { isolationLevel: "read committed" },
    );
    if (changed) warn();
  } catch (error) {
    if (error instanceof EnvironmentError) throw error;
    throw new EnvironmentError("Initial owner setup failed");
  }
}

type Proof = { kind: "registration"; email: string; verificationId: string };

export function createRegistrationService(db: PostgresJsDatabase, secret: Buffer) {
  async function available(budget: Budget) {
    try {
      budget.check();
      const open = await registrationAvailable(db);
      budget.check();
      return open;
    } catch {
      throw new AuthUnavailable(false);
    }
  }

  async function register(proof: Proof, timeZone: string | undefined, budget: Budget) {
    const key = accountKey(secret, "email", proof.email);
    const zone = workspaceZone(timeZone);
    let committing = false;
    try {
      budget.check();
      return await db.transaction(
        async (tx) => {
          const store = registrationStore(tx, budget);
          if (!(await store.eligible(key, proof.verificationId))) return;
          const user = await store.insertUser(proof.email, true);
          if (!user) return;
          await store.insertWorkspace(user.userId, slug(), zone);
          await store.clearMarker(key);
          budget.check();
          committing = true;
          return { ...user, email: proof.email, kind: "registered" as const };
        },
        { isolationLevel: "read committed" },
      );
    } catch (error) {
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }
  return { available, register };
}
