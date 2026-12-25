import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import { securityEvents } from "../../db/schema/security-events.ts";
import type { Budget } from "./auth.repository.ts";

const signInEvent = z.strictObject({
  browserFamily: z.enum(["Edge", "Firefox", "Chrome", "Safari"]).nullable(),
  ipAddress: z.union([z.ipv4(), z.ipv6()]),
  osFamily: z.enum(["Windows", "Android", "iOS", "macOS", "Linux"]).nullable(),
  outcome: z.enum(["failure", "blocked"]),
  requestId: z.uuid(),
});
export type SignInEvent = z.infer<typeof signInEvent>;

export async function insertEvent(db: PostgresJsDatabase, event: SignInEvent, budget: Budget) {
  budget.check();
  await db.transaction(async (tx) => {
    await budget.beforeStatement(tx);
    await tx.insert(securityEvents).values({ eventType: "sign_in", ...signInEvent.parse(event) });
    budget.check();
  });
}
