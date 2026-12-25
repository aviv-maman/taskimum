import { sql } from "drizzle-orm";
import { integer, pgTable, text } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { registrationMode } from "../../src/db/schema/application-settings.ts";
import type {
  sessions,
  users,
  VerificationContext,
  verifications,
} from "../../src/db/schema/auth.ts";
import type { otpLimits } from "../../src/db/schema/otp-limits.ts";
import type { securityEvents } from "../../src/db/schema/security-events.ts";

export function checkAuthenticationTypes(
  user: typeof users.$inferSelect,
  session: typeof sessions.$inferSelect,
  challenge: typeof verifications.$inferSelect,
  limit: typeof otpLimits.$inferSelect,
  event: typeof securityEvents.$inferInsert,
) {
  const version: bigint = user.authVersion;
  const digest: Buffer = session.tokenDigest;
  const deadline: string | null = challenge.authorizationExpiresAt;
  const history: string[] = limit.requestTimes;
  // @ts-expect-error Versions must never pass through floating point.
  user.authVersion = 42;
  // @ts-expect-error Digests use binary storage.
  session.tokenDigest = "invalid";
  // @ts-expect-error Unknown accounting scopes are not supported.
  limit.scope = "session";
  // @ts-expect-error Unknown event types are not supported.
  event.eventType = "other";
  // @ts-expect-error An existing-user verification requires the original user and version.
  const invalid: VerificationContext = {
    addressChangeDigest: null,
    authorizationExpiresAt: null,
    authVersion: null,
    initiatingSessionId: null,
    kind: "sign-in",
    recoveryCodeId: null,
    userId: null,
  };
  return { deadline, digest, history, invalid, version };
}

// Compile-only fixture. Keep this table outside Drizzle Kit's schema directory.
const example = pgTable("type_check", {
  derived: text().generatedAlwaysAs(sql`upper(name)`),
  id: integer().generatedAlwaysAsIdentity().primaryKey(),
  mode: registrationMode().notNull(),
  name: text().notNull(),
});

type Insert = typeof example.$inferInsert;
type Row = typeof example.$inferSelect;

export function checkDatabaseTypes(db: PostgresJsDatabase, row: Row) {
  const mode: "open" | "disabled" = row.mode;
  const derived: string | null = row.derived;
  const valid: Insert = { mode, name: row.name };
  db.insert(example).values([valid, { mode: "open", name: "a" }, { mode: "disabled", name: "b" }]);
  db.select().from(example).where(sql`${example.id} = ${row.id}`);

  // @ts-expect-error Unknown registration modes must be rejected.
  db.insert(example).values({ ...valid, mode: "invalid" });
  // @ts-expect-error The name is text.
  db.insert(example).values({ ...valid, name: 42 });
  // @ts-expect-error The mode has no default.
  db.insert(example).values({ name: row.name });
  // @ts-expect-error The database computes this value.
  db.insert(example).values({ ...valid, derived });
  // @ts-expect-error Identity-always columns cannot be assigned on a normal insert.
  db.insert(example).values({ ...valid, id: 1 });
  // @ts-expect-error A number is not a SQL predicate.
  db.select().from(example).where(1);
}
