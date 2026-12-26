import { readFileSync } from "node:fs";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { ReservedSql } from "postgres";
import { z } from "zod";

const journal = z.object({
  entries: z.array(
    z.object({ tag: z.string().regex(/^\d+_[a-z0-9]+(?:-[a-z0-9]+)*$/), when: z.int().positive() }),
  ),
});

export class MigrationError extends Error {}

export async function migrate(session: ReservedSql, migrationsFolder: string): Promise<void> {
  const [lock] =
    await session`select pg_try_advisory_lock(hashtextextended('taskimum-migrations', 0)) as acquired`;
  if (!lock?.acquired) throw new MigrationError("Another migration is in progress");
  const { entries } = journal.parse(
    JSON.parse(readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf8")),
  );
  const files = readMigrationFiles({ migrationsFolder });
  const timings = new Map<string, number>();
  let filename: string | undefined;
  let start = 0;
  await session`begin`;
  try {
    await session`create schema if not exists drizzle`;
    await session`create table if not exists drizzle.__drizzle_migrations (
      id serial primary key, hash text not null, created_at bigint not null unique
    )`;
    const applied =
      await session`select hash, created_at from drizzle.__drizzle_migrations order by created_at`;
    if (applied.length > files.length)
      throw new MigrationError("Missing previously applied migrations");
    for (const [index, file] of files.entries()) {
      const entry = entries[index];
      if (
        !entry ||
        entry.when !== file.folderMillis ||
        entry.when <= (entries[index - 1]?.when ?? 0)
      ) {
        throw new MigrationError("Invalid migration order");
      }
      const previous = applied[index];
      if (previous) {
        if (Number(previous.created_at) !== entry.when || previous.hash !== file.hash) {
          throw new MigrationError("Previously applied migration changed");
        }
        continue;
      }
      filename = `${entry.tag}.sql`;
      start = performance.now();
      for (const statement of file.sql) {
        if (statement.trim()) await session.unsafe(statement);
      }
      await session`insert into drizzle.__drizzle_migrations (hash, created_at) values (${file.hash}, ${entry.when})`;
      timings.set(filename, Math.round(performance.now() - start));
      filename = undefined;
    }
    await session`commit`;
  } catch (error) {
    await session`rollback`.catch(() => undefined);
    if (filename)
      process.stderr.write(
        `${filename} failed after ${Math.round(performance.now() - start)} ms\n`,
      );
    for (const [name, ms] of timings) process.stderr.write(`${name} uncommitted (${ms} ms)\n`);
    throw error;
  }
  for (const [name, ms] of timings) process.stdout.write(`${name} committed (${ms} ms)\n`);
  if (!timings.size) process.stdout.write("No pending migrations\n");
}
