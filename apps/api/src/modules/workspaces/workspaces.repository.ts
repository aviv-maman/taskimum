import { and, eq, type SQL, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { requestBudget } from "../../db/request.ts";
import { workspaces } from "../../db/schema/workspaces.ts";

export type Budget = ReturnType<typeof requestBudget>;
export type Transaction = Parameters<Budget["beforeStatement"]>[0];

export async function insertWorkspace(
  tx: Transaction,
  values: typeof workspaces.$inferInsert,
): Promise<{ pid: number; workspaceId: string }> {
  const [row] = await tx
    .insert(workspaces)
    .values(values)
    .returning({ pid: sql<number>`pg_backend_pid()`, workspaceId: workspaces.id });
  if (!row) throw new Error("Workspace creation failed");

  return row;
}

const fields = { name: workspaces.name, slug: workspaces.slug, timeZone: workspaces.timeZone };

function owned(userId: string, slug?: string): SQL<unknown> | undefined {
  return and(
    eq(workspaces.ownerUserId, userId),
    slug === undefined ? undefined : eq(workspaces.slug, slug),
  );
}

export async function readOwned(
  db: PostgresJsDatabase,
  userId: string,
  slug?: string,
): Promise<{ name: string; slug: string; timeZone: string } | undefined> {
  const [row] = await db.select(fields).from(workspaces).where(owned(userId, slug));

  return row;
}

export async function lockOwned(
  tx: Transaction,
  userId: string,
  slug: string,
): Promise<{ name: string; slug: string; timeZone: string } | undefined> {
  const [row] = await tx.select(fields).from(workspaces).where(owned(userId, slug)).for("update");

  return row;
}

export async function updateOwned(
  tx: Transaction,
  userId: string,
  slug: string,
  changes: Partial<{ name: string; timeZone: string }>,
): Promise<{ name: string; slug: string; timeZone: string } | undefined> {
  const [row] = await tx
    .update(workspaces)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(owned(userId, slug))
    .returning(fields);

  return row;
}
