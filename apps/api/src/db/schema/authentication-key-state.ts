import { sql } from "drizzle-orm";
import { check, pgTable, smallint } from "drizzle-orm/pg-core";
import { binary, instant } from "../columns.ts";

export const authenticationKeyState = pgTable(
  "authentication_key_state",
  {
    id: smallint().primaryKey(),
    keyFingerprint: binary("key_fingerprint").notNull(),
    maintenanceStartedAt: instant("maintenance_started_at"),
    updatedAt: instant("updated_at").notNull(),
  },
  () => [
    check("authentication_key_state_singleton", sql`id = 1`),
    check("authentication_key_state_fingerprint", sql`octet_length(key_fingerprint) = 32`),
  ],
);
