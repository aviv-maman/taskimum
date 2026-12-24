import { sql } from "drizzle-orm";
import { integer, pgTable, text } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { registrationMode } from "../../src/db/schema/application-settings.ts";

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
