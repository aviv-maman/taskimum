import { sql } from "drizzle-orm";
import { check, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "../columns.ts";
import { users } from "./auth.ts";

export const workspaces = pgTable(
  "workspaces",
  {
    id: id(),
    name: text().notNull(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "restrict" }),
    slug: text().notNull().unique(),
    timeZone: text("time_zone").notNull(),
    ...timestamps(),
  },
  () => [check("workspaces_slug", sql`slug collate "C" ~ '^ws-[0-9a-f]{24}$'`)],
);
