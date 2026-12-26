import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { AuthKeys } from "../../config/env.ts";
import { statementFailure } from "../../db/request.ts";
import { type Budget, repository } from "./auth.repository.ts";
import type { Intent } from "./auth.schemas.ts";
import type { Message } from "./delivery.ts";
import {
  accountKey,
  digest,
  identifier,
  matches,
  newCode,
  type Proof,
  type StoredProof,
} from "./otp.ts";
import { lockIdentity, type SessionContext, SessionRejected } from "./session-guard.ts";

export type OtpService = {
  consume: (
    email: string,
    intent: Operation,
    code: string,
    budget: Budget,
  ) => Promise<Consumed | null>;
  issue: (
    email: string,
    intent: Operation,
    ip: string,
    budget: Budget,
  ) => Promise<Extract<Message, { code: string }> | undefined>;
};

export class Throttled extends Error {
  readonly seconds: number;
  constructor(seconds: number) {
    super("OTP limit exceeded");
    this.seconds = seconds;
  }
}
export class AuthUnavailable extends Error {
  readonly uncertain: boolean;
  constructor(uncertain: boolean) {
    super("Authentication unavailable");
    this.uncertain = uncertain;
  }
}
type Consumed = { email: string } & (
  | { kind: "registration"; verificationId: string }
  | { kind: "sign-in"; userId: string; authVersion: bigint }
);
type Operation = Intent | SessionContext;

async function validateOperation(
  tx: Parameters<Budget["beforeStatement"]>[0],
  email: string,
  operation: Operation,
  budget: Budget,
): Promise<void> {
  if (operation === "sign-in" || operation === "register") return;
  if (!operation || operation.email !== email) throw new SessionRejected();
  await lockIdentity(tx, operation, budget);
}

export function createOtpService(
  db: PostgresJsDatabase,
  { OTP_HMAC_SECRET: secret, OTP_RATE_LIMIT_SECRET: limits }: AuthKeys,
): OtpService {
  async function issue(
    email: string,
    intent: Operation,
    ip: string,
    budget: Budget,
  ): Promise<Extract<Message, { code: string }> | undefined> {
    let committing = false;
    try {
      budget.check();

      return await db.transaction(
        async (tx) => {
          const store = repository(tx, budget);
          const address = await store.lock("email", accountKey(limits, "email", email));
          const client = await store.lock("ip", accountKey(limits, "ip", ip));
          const target = identifier(email);
          const previous = await store.current(target);
          await validateOperation(tx, email, intent, budget);
          const validUntil = performance.now() + 300_000;
          const { stamp, wait, id } = await store.window(address.id, client.id);
          if (wait) throw new Throttled(wait);
          const open = typeof intent === "string" && (await store.registrationOpen());
          const account =
            typeof intent === "string"
              ? await store.account(email)
              : { authVersion: intent.authVersion, userId: intent.userId };
          if (previous) await store.remove(previous.id);
          let message: Extract<Message, { code: string }> | undefined;
          let record: StoredProof | undefined;
          if ((intent !== "register" && account) || (intent === "register" && !account && open)) {
            const proof: Proof = account
              ? { id, identifier: target, kind: "sign-in", ...account }
              : { authVersion: null, id, identifier: target, kind: "registration", userId: null };
            const code = newCode(secret, previous);
            record = { ...proof, codeDigest: digest(secret, proof, code) };
            message = { code, email, kind: proof.kind, validUntil };
          }
          await store.insertEligible(record, stamp);
          await store.chargeRequests(
            address.id,
            client.id,
            stamp,
            record?.kind === "registration" ? id : null,
          );
          budget.check();
          committing = true;

          return message;
        },
        { isolationLevel: "read committed" },
      );
    } catch (error) {
      if (error instanceof Throttled || error instanceof SessionRejected) throw error;
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  async function consume(
    email: string,
    intent: Operation,
    code: string,
    budget: Budget,
  ): Promise<Consumed | null> {
    let committing = false;
    try {
      budget.check();
      const result = await db.transaction(
        async (tx) => {
          const store = repository(tx, budget);
          const address = await store.lock("email", accountKey(limits, "email", email));
          const current = await store.current(identifier(email));
          await validateOperation(tx, email, intent, budget);
          const { stamp, wait } = await store.window(address.id);
          if (wait) throw new Throttled(wait);
          const open = typeof intent === "string" && (await store.registrationOpen());
          let accepted = false;
          if (current && matches(secret, current, code)) {
            accepted =
              current.kind === "registration"
                ? await store.consumeRegistration(
                    current.id,
                    address.id,
                    intent === "register" && open,
                  )
                : await store.consume(current.id);
          }
          if (!accepted) await store.chargeFailure(address.id, stamp, current?.id);
          budget.check();
          committing = true;

          return accepted &&
            current &&
            (current.kind === "sign-in"
              ? intent === "sign-in" ||
                (typeof intent === "object" &&
                  current.userId === intent.userId &&
                  current.authVersion === intent.authVersion)
              : intent === "register" && open && address.marker === current.id)
            ? current
            : null;
        },
        { isolationLevel: "read committed" },
      );
      if (!result) return null;

      return result.kind === "registration"
        ? { email, kind: "registration", verificationId: result.id }
        : { authVersion: result.authVersion, email, kind: "sign-in", userId: result.userId };
    } catch (error) {
      if (error instanceof Throttled || error instanceof SessionRejected) throw error;
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  return { consume, issue };
}
