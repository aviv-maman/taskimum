import { execFileSync, spawnSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { sourceFindings } from "./check-astryx.mts";
import type { conventionFindings } from "./check-conventions.mts";

// Git hooks may inherit a temporary index (for example during a partial commit).
const root = resolve(".tmp-review");
mkdirSync(root, { recursive: true });
const temp = mkdtempSync(join(root, "index-"));
const cwd = join(temp, "workspace");
const env = { ...process.env };
for (const name of execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" })
  .trim()
  .split("\n"))
  delete env[name];

function check(bin: string, args: string[]): void {
  execFileSync(process.execPath, [resolve("node_modules", bin), ...args], {
    cwd,
    env,
    stdio: "inherit",
  });
}

function checkBiome(files: string[]): void {
  const bin = "@biomejs/biome/bin/biome";
  const args = [
    "check",
    "--no-errors-on-unmatched",
    "--enforce-assist=true",
    "--diagnostic-level=info",
    ...files,
  ];
  // Info diagnostics do not affect Biome's exit status. Keep its normal output for findings.
  const result = spawnSync(
    process.execPath,
    [resolve("node_modules", bin), ...args, "--reporter=json"],
    {
      cwd,
      encoding: "utf8",
      env,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    check(bin, args);
    throw new Error("Biome could not report staged diagnostics.");
  }
  const { summary }: { summary: { infos: number; warnings: number } } = JSON.parse(result.stdout);
  if (!Number.isInteger(summary?.infos) || !Number.isInteger(summary.warnings))
    throw new Error("Unexpected Biome report. Check the installed Biome version.");
  if (summary.infos || summary.warnings) check(bin, args);
  if (summary.infos) throw new Error("Resolve Biome Info diagnostics before committing.");
}

function checkFiles(paths: string[], checkWeb: typeof sourceFindings): void {
  const prefix = "apps/web/";
  const web = paths
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length));
  if (web.length) {
    const findings = checkWeb(join(cwd, prefix), web);
    if (findings.length) throw new Error(findings.map((message) => prefix + message).join("\n"));
  }

  const files: string[] = [];
  for (const path of paths) {
    const file = join(cwd, path);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
    const data = readFileSync(file);
    if (data.subarray(0, 8000).includes(0)) continue;
    if (data.includes(13)) throw new Error(`Use LF line endings in ${path}`);
    files.push(`./${path}`);
  }
  if (!files.length) return;
  checkBiome(files);
  const markdown = files.filter((file) => file.endsWith(".md"));
  if (markdown.length)
    check(
      "markdownlint-cli2/markdownlint-cli2-bin.mjs",
      markdown.map((file) => `:${file}`),
    );
  const spell = files.filter(
    (file) => /\.(md|tsx?|mts|css)$/.test(file) || file === "./apps/web/src/messages/en.json",
  );
  if (spell.length)
    check("cspell/bin.mjs", [
      "--no-progress",
      "--no-must-find-files",
      ...spell.map((file) => pathToFileURL(join(cwd, file)).href),
    ]);
}

function stagedScript(name: string): string {
  const path = join(cwd, "scripts", name);
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Missing staged checker scripts/${name}.`);
  }

  return pathToFileURL(path).href;
}

try {
  mkdirSync(cwd);
  execFileSync("git", ["checkout-index", "--all", `--prefix=${cwd}${sep}`]);
  // Isolate tool discovery from the parent checkout and its ignored scratch directory.
  execFileSync("git", ["init", "--quiet"], { cwd, env });
  // Keep relative pnpm links into the root store valid in the staged workspace.
  for (const path of ["node_modules", "apps/api/node_modules", "apps/web/node_modules"]) {
    symlinkSync(realpathSync.native(path), join(cwd, path), "junction");
  }
  const checkWeb: typeof sourceFindings = (await import(stagedScript("check-astryx.mts")))
    .sourceFindings;
  const checkConventions: typeof conventionFindings = (
    await import(stagedScript("check-conventions.mts"))
  ).conventionFindings;
  // Include deletions and both sides of renames so required web entries cannot disappear.
  const paths = execFileSync("git", ["diff", "--cached", "--name-only", "--no-renames", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  for (let i = 0; i < paths.length; i += 50) checkFiles(paths.slice(i, i + 50), checkWeb);
  const findings = checkConventions(cwd, paths);
  if (findings.length) throw new Error(findings.join("\n"));
  execFileSync(process.execPath, ["scripts/check-env.mts", process.cwd()], {
    cwd,
    env,
    stdio: "inherit",
  });
} catch (error) {
  if (error instanceof Error && !("status" in error)) process.stderr.write(`${error.message}\n`);
  process.stderr.write(
    "Check installed dependencies and fix the reported issues before retrying.\n",
  );
  process.exitCode = 1;
} finally {
  rmSync(temp, { force: true, maxRetries: 3, recursive: true });
}
