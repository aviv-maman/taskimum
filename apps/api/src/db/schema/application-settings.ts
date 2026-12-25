import { sql } from "drizzle-orm";
import { check, pgEnum, pgTable, smallint, uuid } from "drizzle-orm/pg-core";
import { timestamps } from "../columns.ts";
import { users } from "./auth.ts";

export const registrationMode = pgEnum("registration_mode", ["open", "disabled"]);

export const applicationSettings = pgTable(
  "application_settings",
  {
    id: smallint().primaryKey().default(1),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    registrationMode: registrationMode("registration_mode").notNull(),
    ...timestamps(),
  },
  () => [check("application_settings_singleton", sql`id = 1`)],
);
