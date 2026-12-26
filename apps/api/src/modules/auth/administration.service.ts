import type { z } from "zod";
import { statementFailure } from "../../db/request.ts";
import { readSettings, saveMode } from "./administration.repository.ts";
import type { Budget } from "./auth.repository.ts";
import type { changeRegistration } from "./auth.schemas.ts";
import { AuthUnavailable } from "./auth.service.ts";
import { type EventSource, insertModeChange } from "./security-events.repository.ts";
import type { SessionDatabase } from "./session.repository.ts";
import {
  lockIdentity,
  requireFresh,
  type SessionContext,
  SessionRejected,
} from "./session-guard.ts";

export async function currentMode(
  db: SessionDatabase,
  userId: string,
  budget: Budget,
): Promise<{ registrationMode: "disabled" | "open" }> {
  try {
    budget.check();
    const settings = await readSettings(db);
    budget.check();
    if (settings.owner !== userId) throw new SessionRejected("FORBIDDEN");

    return { registrationMode: settings.mode };
  } catch (error) {
    if (error instanceof SessionRejected) throw error;
    throw new AuthUnavailable(false);
  }
}

export async function changeMode(
  db: SessionDatabase,
  actor: SessionContext,
  change: z.infer<typeof changeRegistration>["registrationMode"],
  source: EventSource,
  budget: Budget,
): Promise<{ registrationMode: "disabled" | "open" } | undefined> {
  let committing = false;
  try {
    budget.check();

    return await db.transaction(
      async (tx) => {
        await budget.beforeStatement(tx);
        const settings = await readSettings(tx, true);
        const { fresh, stamp, user } = await lockIdentity(tx, actor, budget);
        if (!user.owner || !user.onboardingComplete || user.id !== settings.owner)
          throw new SessionRejected("FORBIDDEN");
        requireFresh(fresh);
        budget.check();
        if (settings.mode !== change.original) return;
        if (settings.mode !== change.value) {
          await budget.beforeStatement(tx);
          await saveMode(tx, change.value, stamp);
          await budget.beforeStatement(tx);
          await insertModeChange(
            tx,
            source,
            user.id,
            settings.mode === "open"
              ? { newMode: "disabled", previousMode: "open" }
              : { newMode: "open", previousMode: "disabled" },
          );
          budget.check();
          committing = true;
        }

        return { registrationMode: change.value };
      },
      { isolationLevel: "read committed" },
    );
  } catch (error) {
    if (error instanceof SessionRejected) throw error;
    throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
  }
}
