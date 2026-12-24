import { execFileSync, execSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

// Git hooks may inherit a temporary index (for example during a partial commit).
const pushing = process.argv[2] === "--push";
const root = resolve(".tmp-review");
mkdirSync(root, { recursive: true });
const temp = mkdtempSync(join(root, pushing ? "push-" : "index-"));
const cwd = join(temp, "workspace");
const env = { ...process.env };
for (const name of execFileSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8" })
  .trim()
  .split("\n"))
  delete env[name];

function check(bin: string, args: string[]) {
  execFileSync(process.execPath, [resolve("node_modules", bin), ...args], {
    cwd,
    env,
    stdio: "inherit",
  });
}

function checkFiles(paths: string[]) {
  const files: string[] = [];
  for (const path of paths) {
    const file = join(cwd, path);
    if (!lstatSync(file).isFile()) continue;
    const data = readFileSync(file);
    if (data.subarray(0, 8000).includes(0)) continue;
    if (data.includes(13)) throw new Error(`Use LF line endings in ${path}`);
    files.push(`./${path}`);
  }
  if (!files.length) return;
  check("@biomejs/biome/bin/biome", ["check", "--no-errors-on-unmatched", ...files]);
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

function checkPush() {
  const options = { cwd, env, stdio: "inherit" } as const;
  // pnpm writes task state under node_modules. Never share this directory with the checkout.
  execSync("pnpm install --offline --frozen-lockfile --ignore-scripts --loglevel=warn", options);
  execSync("pnpm env:check", options);
  execSync("pnpm typecheck", options);
  execSync("pnpm test:unit", options);
}

try {
  mkdirSync(cwd);
  const gitEnv = pushing ? { ...process.env, GIT_INDEX_FILE: join(temp, "index") } : process.env;
  if (pushing) {
    const commit = process.argv[3];
    if (!commit) throw new Error("Missing outgoing commit");
    execFileSync("git", ["read-tree", commit], { env: gitEnv });
  }
  execFileSync("git", ["checkout-index", "--all", `--prefix=${cwd}${sep}`], { env: gitEnv });
  // Isolate tool discovery from the parent checkout and its ignored scratch directory.
  execFileSync("git", ["init", "--quiet"], { cwd, env });
  if (pushing) {
    checkPush();
  } else {
    for (const app of ["apps/api", "apps/web"]) {
      symlinkSync(resolve(app, "node_modules"), join(cwd, app, "node_modules"), "junction");
    }
    const paths = execFileSync(
      "git",
      ["diff", "--cached", "--name-only", "--diff-filter=d", "-z"],
      { encoding: "utf8" },
    )
      .split("\0")
      .filter(Boolean);
    for (let i = 0; i < paths.length; i += 50) checkFiles(paths.slice(i, i + 50));
    execFileSync(process.execPath, ["scripts/check-env.mts", process.cwd()], {
      cwd,
      env,
      stdio: "inherit",
    });
  }
} catch (error) {
  if (error instanceof Error && !("status" in error)) process.stderr.write(`${error.message}\n`);
  process.stderr.write(
    pushing
      ? "Check the offline install or commit the reported fixes before retrying the push.\n"
      : "Check installed dependencies and fix the reported issues before retrying.\n",
  );
  process.exitCode = 1;
} finally {
  rmSync(temp, { force: true, maxRetries: 3, recursive: true });
}
