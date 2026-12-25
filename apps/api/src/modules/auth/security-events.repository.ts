import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import { securityEvents } from "../../db/schema/security-events.ts";
import type { Budget } from "./auth.repository.ts";

const eventFields = z.strictObject({
  browserFamily: z.enum(["Edge", "Firefox", "Chrome", "Safari"]).nullable(),
  ipAddress: z.union([z.ipv4(), z.ipv6()]).nullable(),
  osFamily: z.enum(["Windows", "Android", "iOS", "macOS", "Linux"]).nullable(),
  outcome: z.enum(["failure", "blocked", "success"]),
  requestId: z.uuid(),
  userId: z.uuidv7().nullable(),
});
const authEvent = z.discriminatedUnion("eventType", [
  eventFields.extend({
    eventType: z.enum([
      "sign_in",
      "account_register",
      "sign_out_all",
      "session_revoke",
      "recovery_codes_regenerate",
      "account_recovery",
      "email_change",
      "owner_recovery",
    ]),
  }),
  eventFields.extend({
    eventType: z.literal("sign_out"),
    outcome: z.enum(["failure", "blocked", "success", "unconfirmed"]),
  }),
]);
export type AuthEvent = z.infer<typeof authEvent>;

export async function insertEvent(db: PostgresJsDatabase, event: AuthEvent, budget: Budget) {
  budget.check();
  await db.transaction(async (tx) => {
    await budget.beforeStatement(tx);
    await tx.insert(securityEvents).values(authEvent.parse(event));
    budget.check();
  });
}
