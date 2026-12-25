import assert from "node:assert/strict";
import type { Sql } from "postgres";

export async function hasDisposableDatabase(pool: Sql) {
  const [target] =
    await pool`select to_regclass('public.migration_probe') is not null as disposable`;
  const disposable = target?.disposable === true;
  if (process.env.CI === "true" && process.env.GITHUB_JOB === "integration") {
    assert(disposable, "The integration job requires public.migration_probe");
  }
  return disposable;
}
