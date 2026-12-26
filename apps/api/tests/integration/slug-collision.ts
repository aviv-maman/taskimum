import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

// Force the real unique constraint to fail before COMMIT, including on an empty installation.
export async function forceSlugCollision(db: PostgresJsDatabase, attempt: () => Promise<unknown>) {
  const original = db.transaction;
  const transaction = original.bind(db);
  db.transaction = (operation, options) =>
    transaction(async (tx) => {
      const result = await operation(tx);
      await tx.execute(sql`with competitor as (
      insert into users(email,name) values(${`${randomUUID()}@example.invalid`},'Test') returning id
    )
    insert into workspaces(owner_user_id,slug,name,time_zone)
    select competitor.id,w.slug,'Test','UTC' from competitor cross join workspaces w limit 1`);
      return result;
    }, options);
  try {
    await attempt();
  } finally {
    db.transaction = original;
  }
}
