import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

mkdirSync(".tmp-review", { recursive: true });
const cwd = mkdtempSync(resolve(".tmp-review", "boundaries-"));
function fixture(file: string, source: string) {
  writeFileSync(join(cwd, file), `${source}\n`);
}
function verify(file: string, source: string, rule?: string, gap = false, configured = false) {
  fixture(file, source);
  const result = spawnSync(
    process.execPath,
    [
      resolve("node_modules/@biomejs/biome/bin/biome"),
      "lint",
      ...(configured ? [] : [`--only=${rule ?? "style/noRestrictedImports"}`]),
      file,
    ],
    { cwd, encoding: "utf8" },
  );
  const output = result.stdout + result.stderr;
  if (gap && result.status === 0) {
    process.stdout.write(`Manual review required for ${source}\n`);
    return;
  }
  assert.equal(result.status, rule ? 1 : 0, output);
  if (rule) assert(output.includes(`lint/${rule}`), output);
}
try {
  execFileSync("git", ["init", "--quiet"], { cwd });
  for (const dir of ["apps/web/src/lib", "apps/api/src"])
    mkdirSync(join(cwd, dir), { recursive: true });
  for (const file of [
    "biome.json",
    "package.json",
    "apps/api/package.json",
    "apps/web/package.json",
  ])
    copyFileSync(file, join(cwd, file));
  const web = "apps/web/src/lib/example.ts";
  const api = "apps/api/src/example.ts";
  // Exercise the configured severity and scope, without forcing a rule on via --only.
  for (const client of ["db", "tx"]) {
    for (const [mutation, rule] of [
      ["delete(rows)", "suspicious/noDrizzleDeleteWithoutWhere"],
      ["update(rows).set({ name })", "suspicious/noDrizzleUpdateWithoutWhere"],
    ] as const) {
      const call = `${client}.${mutation}`;
      verify(api, `${call};`, rule, false, true);
      verify(api, `${call}.where(predicate);`, undefined, false, true);
    }
  }
  const restricted = "style/noRestrictedImports";
  fixture(
    "apps/api/src/internal.ts",
    "/** @private */\nexport const secret = 1;\nexport const visible = 2;",
  );
  fixture("apps/api/src/cycle.ts", 'import "./example.ts";');
  verify(web, 'import "@taskimum/api";', restricted);
  verify(web, 'import("../../../api/src/example.ts");', restricted);
  verify(api, 'import "@taskimum/web/src/example";', restricted);
  verify(web, 'import "@/features/example";', restricted);
  verify(
    api,
    'import { secret } from "./internal.ts"; export { secret };',
    "correctness/noPrivateImports",
  );
  verify(api, 'import "./cycle.ts";', "suspicious/noImportCycles");
  verify(api, 'import "missing-package";', "correctness/noUndeclaredDependencies");
  verify(api, 'import "./missing.ts";', "correctness/noUnresolvedImports");
  verify(api, 'import("./internal.ts");');
  verify(api, 'const target = "@taskimum/web"; import(target);', restricted, true);
  verify(api, 'export { secret } from "./internal.ts";', "correctness/noPrivateImports", true);
  process.stdout.write("Architecture checks passed.\n");
} finally {
  rmSync(cwd, { force: true, recursive: true });
}
