import { statementFailure } from "../../db/request.ts";
import type { Budget } from "./auth.repository.ts";
import { AuthUnavailable } from "./auth.service.ts";
import {
  completeOnboarding,
  type IssuedCodes,
  invalidateCodes,
  issueCodes,
  lockCodes,
  lockOwner,
  saveName,
} from "./recovery.repository.ts";
import { type CodeState, classifyCodes } from "./recovery-codes.ts";
import { type SessionDatabase, sessionTiming } from "./session.repository.ts";
import {
  lockIdentity,
  requireFresh,
  type SessionContext,
  SessionRejected,
} from "./session-guard.ts";

export type RecoveryService = {
  confirm: (
    context: SessionContext,
    expectedSetVersion: string | undefined,
    budget: Budget,
  ) => Promise<{ readonly onboardingComplete: true }>;
  rename: (context: SessionContext, name: string, budget: Budget) => Promise<{ name: string }>;
  status: (context: SessionContext, budget: Budget) => Promise<CodeState>;
  write: (context: SessionContext, action: CodeAction, budget: Budget) => Promise<IssuedCodes>;
};

export class CodesChanged extends Error {}

export type CodeAction =
  | { kind: "issue" }
  | { kind: "regenerate"; expectedSetVersion: string; confirmed: true }
  | { kind: "repair"; confirmed: true };

type Transaction = Parameters<Budget["beforeStatement"]>[0];

export function createRecoveryService(db: SessionDatabase, warn: () => void): RecoveryService {
  async function run<T>(
    context: SessionContext,
    budget: Budget,
    operation: (tx: Transaction, owner: boolean, complete: boolean) => Promise<T>,
  ): Promise<T> {
    let committing = false;
    try {
      budget.check();
      const result = await db.transaction(
        async (tx) => {
          const owner = await lockOwner(tx, budget);
          const { user } = await lockIdentity(tx, context, budget);
          if (user.owner !== (owner === user.id)) throw new Error("Inconsistent ownership");
          const result = await operation(tx, user.owner, user.onboardingComplete);
          budget.check();
          committing = true;

          return result;
        },
        { isolationLevel: "read committed" },
      );
      budget.check();

      return result;
    } catch (error) {
      if (error instanceof SessionRejected || error instanceof CodesChanged) throw error;
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  async function inspect(
    tx: Transaction,
    context: SessionContext,
    complete: boolean,
    budget: Budget,
  ): Promise<{ fresh: boolean; state: CodeState }> {
    const rows = await lockCodes(tx, context.userId, budget);
    const [session] = await sessionTiming(tx, context.userId, [context.sessionId], budget);
    if (!session) throw new SessionRejected();
    const state = classifyCodes(context.userId, complete, rows);
    if (state.status === "inconsistent") warn();

    return { fresh: session.fresh, state };
  }

  function status(context: SessionContext, budget: Budget): Promise<CodeState> {
    return run(context, budget, async (tx, owner, complete) => {
      if (owner) throw new SessionRejected("FORBIDDEN");

      return (await inspect(tx, context, complete, budget)).state;
    });
  }

  function write(
    context: SessionContext,
    action: CodeAction,
    budget: Budget,
  ): Promise<IssuedCodes> {
    return run(context, budget, async (tx, owner, complete) => {
      if (owner) throw new SessionRejected("FORBIDDEN");
      const { state, fresh } = await inspect(tx, context, complete, budget);
      if (action.kind === "issue") {
        if (state.status !== "unissued") throw new CodesChanged();
      } else {
        if (!action.confirmed) throw new SessionRejected("FORBIDDEN");
        if (
          action.kind === "repair"
            ? state.status !== "inconsistent"
            : state.status !== "complete" || state.setVersion !== action.expectedSetVersion
        )
          throw new CodesChanged();
      }
      requireFresh(fresh);
      if (action.kind !== "issue") await invalidateCodes(tx, context.userId, budget);

      return issueCodes(tx, context.userId, budget);
    });
  }

  function confirm(
    context: SessionContext,
    expectedSetVersion: string | undefined,
    budget: Budget,
  ): Promise<{ readonly onboardingComplete: true }> {
    return run(context, budget, async (tx, owner, complete) => {
      if (owner) {
        if (expectedSetVersion !== undefined) throw new SessionRejected("FORBIDDEN");
      } else {
        const { state } = await inspect(tx, context, complete, budget);
        if (state.status !== "complete" || state.setVersion !== expectedSetVersion)
          throw new CodesChanged();
      }
      if (!complete) await completeOnboarding(tx, context.userId, budget);

      return { onboardingComplete: true } as const;
    });
  }

  function rename(
    context: SessionContext,
    name: string,
    budget: Budget,
  ): Promise<{ name: string }> {
    return run(context, budget, async (tx) => {
      await saveName(tx, context.userId, name, budget);

      return { name };
    });
  }

  return { confirm, rename, status, write };
}
