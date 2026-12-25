import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { z } from "zod";
import { migrationSettings } from "../../src/config/env.ts";
import { connectDatabase, verifyIdentity } from "../../src/db/client.ts";

// PostgreSQL function names below. cspell:words xact pids
assert.equal(process.env.CI, "true");
assert.equal(process.env.GITHUB_JOB, "integration");
const { connection } = migrationSettings("migrate-test");
const sql = connectDatabase(connection, "taskimum-migrations");
const cwd = mkdtempSync(join(tmpdir(), "taskimum-migrations-"));
const migrationsFolder = join(cwd, "src/db/migrations");
const db = resolve(import.meta.dirname, "../../src/db");

// Same entry point as db:migrate:test. Only the working directory (fixtures) changes.
function migrate(timeout = 15_000) {
  return new Promise<{ code: number | string | undefined; stdout: string; stderr: string }>(
    (done) => {
      execFile(
        process.execPath,
        [join(db, "command.ts"), "migrate-test"],
        { cwd, timeout },
        (error, stdout, stderr) => done({ code: error ? error.code : 0, stderr, stdout }),
      );
    },
  );
}

async function history() {
  const rows =
    await sql`select id, hash, created_at from drizzle.__drizzle_migrations order by created_at`;
  return [...rows];
}

async function checkBaseline() {
  // This probe releases its own transaction lock at the end of the statement.
  const [result] =
    await sql`select pg_try_advisory_xact_lock(hashtextextended('taskimum-migrations', 0)) as available`;
  assert.equal(result?.available, true, "Migration lock was not released");
  assert.deepEqual(
    (await sql`select id from public.migration_probe`).map((row) => row.id),
    [1],
  );
}

async function checkBatch() {
  assert.deepEqual([...(await sql`select id from batch_first`)], [{ id: 1 }]);
  assert.deepEqual([...(await sql`select id from batch_second`)], [{ id: 1 }]);
  await checkBaseline();
}

try {
  await verifyIdentity(sql, connection);
  await checkBaseline();
  const baseline = await history();
  assert(baseline.length > 0);
  cpSync(join(db, "migrations"), migrationsFolder, { recursive: true });
  const journal = join(migrationsFolder, "meta/_journal.json");
  const entries = z
    .array(z.object({ tag: z.string(), when: z.int() }))
    .parse(JSON.parse(readFileSync(journal, "utf8")).entries);
  const last = entries.at(-1);
  assert(last);
  entries.push(
    { tag: "9001_first", when: last.when + 1 },
    { tag: "9002_second", when: last.when + 2 },
  );
  writeFileSync(journal, JSON.stringify({ entries }));
  writeFileSync(
    join(migrationsFolder, "9001_first.sql"),
    "create table batch_first as select 1 as id",
  );
  const second = join(migrationsFolder, "9002_second.sql");
  const create =
    "create table batch_second as select id from batch_first;\n--> statement-breakpoint\n";
  writeFileSync(second, `${create}select 1 / 0`);

  const failed = await migrate();
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /9001_first\.sql uncommitted/);
  assert.match(failed.stderr, /9002_second\.sql failed/);
  await checkBaseline();
  assert.deepEqual(await history(), baseline);
  const [tables] =
    await sql`select to_regclass('public.batch_first') as a, to_regclass('public.batch_second') as b`;
  assert.deepEqual(tables, { a: null, b: null });

  // Pause the corrected command inside its second migration using a separate two-key lock.
  writeFileSync(second, `${create}select pg_advisory_xact_lock(9001, 9002)`);
  const gate = await sql.reserve();
  try {
    await gate`select pg_advisory_lock(9001, 9002)`;
    const first = migrate();
    try {
      await expect
        .poll(async () => {
          const waiting = await gate`select 1 from pg_locks where not granted
          and pg_backend_pid() = any(pg_blocking_pids(pid))`;
          return waiting.length;
        })
        .toBe(1);
      const competitor = await migrate(5_000);
      assert.equal(competitor.code, 1);
      assert.equal(competitor.stderr.trim(), "Another migration is in progress");
    } finally {
      await gate`select pg_advisory_unlock(9001, 9002)`;
      assert.equal((await first).code, 0, "Corrected migration batch failed");
    }
  } finally {
    gate.release();
  }

  await checkBatch();
  const completed = await history();
  assert.deepEqual(completed.slice(0, baseline.length), baseline);
  assert.deepEqual(
    completed.map((row) => [row.hash, Number(row.created_at)]),
    readMigrationFiles({ migrationsFolder }).map((file) => [file.hash, file.folderMillis]),
  );
  const replay = await migrate();
  assert.equal(replay.code, 0);
  assert.equal(replay.stdout.trim(), "No pending migrations");
  assert.deepEqual(await history(), completed);
  await checkBatch();
  process.stdout.write("Migration rollback, exclusion, recovery and replay passed.\n");
} finally {
  await sql.end();
  rmSync(cwd, { force: true, maxRetries: 4, recursive: true });
}
