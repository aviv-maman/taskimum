import { randomUUID } from "node:crypto";
import type { ApiEnv } from "../../config/env.ts";
import { createDatabase } from "../../db/client.ts";
import { requestBudget } from "../../db/request.ts";
import { emailAddress, otp } from "./auth.schemas.ts";
import { AuthUnavailable, Throttled } from "./auth.service.ts";
import { ownerAddress } from "./identity.repository.ts";
import { createIdentityService } from "./identity.service.ts";
import { authEvents } from "./security-events.ts";
import { smtpSender } from "./smtp.ts";

export async function recoverOwner(
  env: ApiEnv,
  signal: AbortSignal,
  ask: (label: string) => Promise<string>,
  report: (text: string) => void,
): Promise<boolean> {
  const budget = (): ReturnType<typeof requestBudget> => requestBudget(signal, 0);

  const database = createDatabase(env);
  const events = authEvents(database.db, () => {
    report("Owner security event unavailable.\n");
  });
  const service = createIdentityService(database.db, env);
  const send = smtpSender(env.smtp);

  const record = (
    outcome: "blocked" | "failure" | "success",
    userId: string | null = null,
  ): Promise<void> =>
    events.record(
      {
        browserFamily: null,
        eventType: "owner_recovery",
        ipAddress: null,
        osFamily: null,
        outcome,
        requestId: randomUUID(),
        userId,
      },
      budget(),
    );
  try {
    await database.initialize();
    const email = await ownerAddress(database.db);
    const input = emailAddress.safeParse(await ask("Replacement email (hidden): "));
    if (!input.success) throw new Error("Invalid address");
    const replacementEmail = input.data;
    const flow = { email, ip: null, kind: "owner-recovery", replacementEmail } as const;
    const message = await service.issue(flow, budget());
    const ms = message ? Math.floor(Math.min(20000, message.validUntil - performance.now())) : 0;
    if (
      !message ||
      ms <= 0 ||
      (await send(message, AbortSignal.any([signal, AbortSignal.timeout(ms)]))) !== "accepted"
    )
      throw new Error("Unable to send verification");
    const code = otp.safeParse(await ask("Verification code (hidden): "));
    if (!code.success) throw new Error("Invalid code");
    const updated = await service.finish(flow, code.data, budget(), async () => {
      const confirmation = await ask(
        `Change the owner email to ${replacementEmail} and end all sessions? Type CHANGE to confirm: `,
      );

      return confirmation === "CHANGE";
    });
    if (!updated) throw new Error("Recovery incomplete");
    report("Owner email updated. Sign in with the new address.\n");
    await record("success", updated.userId);
    const notified = await send(
      { email, kind: "email-changed", validUntil: performance.now() + 20000 },
      AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    );
    if (notified !== "accepted") report("Owner notification unconfirmed.\n");

    return true;
  } catch (error) {
    if (error instanceof AuthUnavailable && error.uncertain)
      report("Recovery outcome unknown. Check the account before taking further action.\n");
    else {
      await record(error instanceof Throttled ? "blocked" : "failure");
      report(
        error instanceof Throttled
          ? `Try again in ${error.seconds} seconds.\n`
          : "Owner recovery did not complete.\n",
      );
    }

    return false;
  } finally {
    events.close();
    await database.close();
  }
}
