import { randomBytes } from "node:crypto";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  type Budget,
  insertWorkspace,
  lockOwned,
  readOwned,
  type Transaction,
  updateOwned,
} from "./workspaces.repository.ts";

type WorkspaceService = {
  read: (
    actor: Actor,
    budget: Budget,
    slug?: string,
  ) => Promise<{ name: string; slug: string; timeZone: string } | undefined>;
  save: (
    actor: Actor,
    budget: Budget,
    slug: string,
    changes: Changes,
  ) => Promise<
    { name: string; slug: string; timeZone: string } | { conflicts: Field[] } | undefined
  >;
};

export function workspaceZone(value: string | undefined): string | undefined {
  if (!value || /^[+-]/.test(value)) return;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return;
  }
}

export function isSlugCollision(error: unknown): boolean {
  const cause = error instanceof Error && error.cause ? error.cause : error;

  return (
    cause instanceof Error &&
    "code" in cause &&
    cause.code === "23505" &&
    "constraint_name" in cause &&
    cause.constraint_name === "workspaces_slug_unique"
  );
}

export async function createPersonalWorkspace(
  tx: Transaction,
  ownerUserId: string,
  zone: string | undefined,
  budget: Budget,
): Promise<{ pid: number; workspaceId: string }> {
  await budget.beforeStatement(tx);

  return insertWorkspace(tx, {
    name: "Personal workspace",
    ownerUserId,
    slug: `ws-${randomBytes(12).toString("hex")}`,
    timeZone: workspaceZone(zone) ?? "UTC",
  });
}

export type Actor = {
  userId: string;
  lock: (tx: Transaction) => Promise<void>;
  recheck: (tx: Transaction) => Promise<void>;
};
type Field = "name" | "timeZone";
type Changes = Partial<Record<Field, { original: string; value: string } | undefined>>;

export function createWorkspaceService(db: PostgresJsDatabase): WorkspaceService {
  async function read(
    actor: Actor,
    budget: Budget,
    slug?: string,
  ): Promise<{ name: string; slug: string; timeZone: string } | undefined> {
    budget.check();
    const workspace = await readOwned(db, actor.userId, slug);
    budget.check();

    return workspace;
  }

  async function save(
    actor: Actor,
    budget: Budget,
    slug: string,
    changes: Changes,
  ): Promise<
    { name: string; slug: string; timeZone: string } | { conflicts: Field[] } | undefined
  > {
    budget.check();

    return db.transaction(
      async (tx) => {
        await actor.lock(tx);
        await budget.beforeStatement(tx);
        const current = await lockOwned(tx, actor.userId, slug);
        await actor.recheck(tx);
        if (!current) return;
        const conflicts: Field[] = [];
        const values: Partial<Record<Field, string>> = {};
        for (const field of ["name", "timeZone"] as const) {
          const change = changes[field];
          if (!change) continue;
          if (change.original !== current[field]) conflicts.push(field);
          if (change.value !== current[field]) values[field] = change.value;
        }
        if (conflicts.length) return { conflicts };
        if (!Object.keys(values).length) return current;
        await budget.beforeStatement(tx);
        const updated = await updateOwned(tx, actor.userId, slug, values);
        budget.check();

        return updated;
      },
      { isolationLevel: "read committed" },
    );
  }

  return { read, save };
}
