import { and, desc, eq, sql } from "drizzle-orm";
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

export async function recentEvents(
  db: PostgresJsDatabase,
  userId: string,
  retentionDays: number,
  budget: Budget,
): Promise<
  Pick<
    typeof securityEvents.$inferSelect,
    "browserFamily" | "createdAt" | "eventType" | "ipAddress" | "osFamily" | "outcome"
  >[]
> {
  budget.check();
  const { eventType, outcome, browserFamily, osFamily, ipAddress, createdAt, id } = securityEvents;
  const rows = await db
    .select({ browserFamily, createdAt, eventType, ipAddress, osFamily, outcome })
    .from(securityEvents)
    .where(
      and(
        eq(securityEvents.userId, userId),
        sql`${createdAt} > statement_timestamp() - ${retentionDays}::int * interval '24 hours'`,
      ),
    )
    .orderBy(desc(createdAt), desc(id))
    .limit(10);
  budget.check();

  return rows.map((row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString() }));
}
export type EventSource = Omit<z.infer<typeof eventFields>, "userId" | "outcome">;

export async function insertModeChange(
  tx: Parameters<Budget["beforeStatement"]>[0],
  source: EventSource,
  userId: string,
  metadata: NonNullable<typeof securityEvents.$inferInsert.metadata>,
): Promise<void> {
  const [event] = await tx
    .insert(securityEvents)
    .values({
      ...source,
      eventType: "registration_mode_change",
      metadata,
      outcome: "success",
      userId,
    })
    .returning({ id: securityEvents.id });
  if (!event) throw new Error("Missing registration event");
}

export async function insertEvent(
  db: PostgresJsDatabase,
  event: AuthEvent,
  budget: Budget,
): Promise<void> {
  budget.check();
  await db.transaction(async (tx) => {
    await budget.beforeStatement(tx);
    await tx.insert(securityEvents).values(authEvent.parse(event));
    budget.check();
  });
}
