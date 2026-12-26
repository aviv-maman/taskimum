import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

// Check Git's tree directly. Windows can run a hook even when its executable bit is missing.
function checkModes(directory: string) {
  for (const hook of [
    "pre-commit",
    "commit-msg",
    "pre-push",
    "post-checkout",
    "post-merge",
    "reminders",
  ]) {
    const file = `.githooks/${hook}`;
    const mode = execFileSync("git", ["ls-tree", "--format=%(objectmode)", "HEAD", "--", file], {
      cwd: directory,
      encoding: "utf8",
    }).trim();
    assert.equal(
      mode,
      "100755",
      `Missing or non-executable ${file}. Restore it and use git add --chmod=+x .githooks`,
    );
  }
}

if (process.argv.includes("--committed")) checkModes(process.cwd());

const root = resolve(".tmp-review");
mkdirSync(root, { recursive: true });
const cwd = mkdtempSync(join(root, "hooks-"));

const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });

function run(args: string[], expected: RegExp, success = false) {
  const result = spawnSync("git", ["hook", "run", ...args], { cwd, encoding: "utf8" });
  const output = result.stdout + result.stderr;
  assert.match(output, expected);
  assert.equal(result.status, success ? 0 : 1, output);
}

try {
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Hook tests");
  git("config", "user.email", "tests@example.invalid");
  git("config", "commit.gpgSign", "false");

  const files = (...args: string[]) =>
    execFileSync("git", ["ls-files", "-z", ...args], { encoding: "utf8" })
      .split("\0")
      .filter(Boolean);
  for (const file of [
    ...files("--cached"),
    ...files("--others", "--exclude-standard", "--", ".githooks", "scripts"),
  ]) {
    const target = join(cwd, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target);
  }
  git("config", "core.hooksPath", "custom");

  const install = () => spawnSync(process.execPath, ["scripts/install-hooks.mts"], { cwd });
  assert.equal(install().status, 1);
  assert.equal(git("config", "--get", "core.hooksPath").trim(), "custom");
  git("config", "core.hooksPath", ".githooks");
  assert.equal(install().status, 0);
  // A relative pnpm link from an app can point back into the workspace store.
  // Check the staged workspace directly, even on machines using absolute junctions.
  const validator = join(cwd, "scripts/check-env.mts");
  writeFileSync(
    validator,
    readFileSync(validator, "utf8") +
      '\nif (!existsSync("node_modules/.pnpm")) throw new Error("Missing staged package store");\n',
  );
  git("add", ".");
  run(["pre-commit"], /switch -c/);
  git("add", "--chmod=+x", ".githooks");
  git("add", "--chmod=-x", ".githooks/pre-push");
  git("commit", "-qm", "fixture", "--no-verify");
  assert.throws(() => checkModes(cwd), /non-executable .githooks\/pre-push/);
  git("add", "--chmod=+x", ".githooks/pre-push");
  git("commit", "-qm", "restore hook mode", "--no-verify");
  checkModes(cwd);
  git("switch", "-qc", "test/hooks");
  const input = join(cwd, ".git/push");

  const push = (updates: string[], expected: RegExp, success = false) => {
    writeFileSync(input, `${updates.join("\n")}\n`);
    run([`--to-stdin=${input}`, "pre-push"], expected, success);
  };
  const tip = git("rev-parse", "HEAD").trim();
  const zero = "0".repeat(tip.length);

  const update = (id: string) => `refs/heads/test/hooks ${id} refs/heads/feature ${zero}`;
  push([update(tip), `(delete) ${zero} refs/heads/main ${tip}`], /open a PR/);
  push([`(delete) ${zero} refs/heads/old ${tip}`], /^$/, true);
  push([update(tip), `refs/heads/main ${tip} refs/heads/other ${zero}`], /Switch to the branch/);

  push([`refs/heads/test/hooks ${tip} refs/heads/main ${zero}`], /open a PR/);
  push([update(git("rev-parse", "HEAD^").trim())], /Switch to the branch/);
  // A normal push needs only Git, even with staged and unstaged edits.
  const probe = "scripts/outgoing.mts";
  writeFileSync(join(cwd, probe), "staged\n");
  git("add", probe);
  writeFileSync(join(cwd, probe), "unstaged\n");
  push([update(tip)], /^$/, true);
  assert.equal(git("show", `:${probe}`), "staged\n");
  assert.equal(readFileSync(join(cwd, probe), "utf8"), "unstaged\n");
  git("restore", "--staged", probe);

  for (const path of ["node_modules", "apps/api/node_modules", "apps/web/node_modules"])
    symlinkSync(resolve(path), join(cwd, path), "junction");

  const source = "apps/api/src/modules/auth/example.repository.ts";
  const sorted = "export const settings = { first: 1, second: 2 };\n";
  const unsorted = "export const settings = { second: 2, first: 1 };\n";
  writeFileSync(join(cwd, source), unsorted);
  git("add", "--", source);
  writeFileSync(join(cwd, source), sorted);
  run(["pre-commit"], /assist\/source\/useSortedKeys/);
  assert.equal(git("show", `:${source}`), unsorted);
  assert.equal(readFileSync(join(cwd, source), "utf8"), sorted);
  git("add", "--", source);
  writeFileSync(join(cwd, source), unsorted);
  run(["pre-commit"], /CSpell.*1/, true);
  assert.equal(readFileSync(join(cwd, source), "utf8"), unsorted);
  writeFileSync(join(cwd, source), `${sorted}export const line = "value" + settings.first;\n`);
  git("add", "--", source);
  run(["pre-commit"], /lint\/style\/useTemplate[\s\S]*Resolve Biome Info/);
  git("restore", "--staged", "--", source);

  const path = "docs/Example [one] & two.md";
  const file = join(cwd, path);
  const ok = "# Example\n";
  writeFileSync(file, ok);
  git("add", "--", path);
  writeFileSync(file, "#invalid\n");
  run(["pre-commit"], /CSpell.*1/, true);
  assert.equal(readFileSync(file, "utf8"), "#invalid\n");
  git("add", "--", path);
  writeFileSync(file, ok);
  run(["pre-commit"], /MD0/);
  assert.equal(git("show", `:${path}`), "#invalid\n");
  git("add", "--", path);
  git("commit", "-qm", "Add fixture", "--no-verify");
  git("mv", path, "docs/renamed [two].md");
  run(["pre-commit"], /CSpell.*1/, true);
  writeFileSync(join(cwd, "docs/renamed [two].md"), "# Example\n\nQzxwvvzz\n");
  git("add", "docs");
  run(["pre-commit"], /Qzxwvvzz/);
  writeFileSync(join(cwd, "scripts/test.mts"), "export const x=1;\n");
  git("add", "scripts/test.mts");
  run(["pre-commit"], /format/);
  const message = join(cwd, ".git/subject");
  for (const subject of [
    "feat(repo)!: Add tests",
    "fixup! Any subject",
    "Merge branch",
    "revert(repo): Undo change",
  ]) {
    writeFileSync(message, `${subject}\n\nOptional body`);
    run(["commit-msg", "--", message], /^$/, true);
  }
  for (const subject of [
    "other(api): No",
    "fix: Missing scope",
    "fix(bad.scope): No",
    "fix(api): lowercase",
    "fix(api): No.",
    `fix(api): A${"x".repeat(90)}`,
  ]) {
    writeFileSync(message, subject);
    run(["commit-msg", "--", message], /Examples/);
  }
  git("switch", "--detach", "-q");
  run(["pre-commit"], /format/);
  git("restore", "--staged", ".");
  run(["pre-commit"], /^$/, true);

  // Exercise the web check in both directions without a production build in the fixture.
  const webPath = "apps/web/src/Codes [one] & two.tsx";
  const webFile = join(cwd, webPath);
  const valid =
    'import { TextArea } from "@astryxdesign/core/TextArea";\n\nexport const view = <TextArea label="Codes" />;\n';
  const invalid = valid.replace("label=", 'controlClassName="custom" label=');
  writeFileSync(webFile, valid);
  git("add", "--", webPath);
  writeFileSync(webFile, invalid);
  const start = performance.now();
  run(["pre-commit"], /CSpell.*1/, true);
  process.stdout.write(`Web pre-commit took ${Math.round(performance.now() - start)} ms.\n`);
  assert.equal(git("show", `:${webPath}`), valid);
  assert.equal(readFileSync(webFile, "utf8"), invalid);
  git("add", "--", webPath);
  writeFileSync(webFile, valid);
  run(["pre-commit"], /Codes .*tsx:3 Remove custom styling/);
  assert.equal(git("show", `:${webPath}`), invalid);
  assert.equal(readFileSync(webFile, "utf8"), valid);
  git("restore", "--staged", ".");
  git("mv", "apps/web/src/styles/globals.css", "apps/web/src/styles/custom.css");
  run(["pre-commit"], /Restore the approved Astryx imports/);
  git("restore", "--staged", ".");

  writeFileSync(file, "Example\r\n");
  const blob = git("hash-object", "-w", "--no-filters", path).trim();
  git("update-index", "--cacheinfo", `100644,${blob},${path}`);
  run(["pre-commit"], /LF line endings/);
  git("restore", "--staged", ".");
  writeFileSync(join(cwd, "apps/api/.env.test"), "NODE_ENV=test\n");
  run(["pre-commit"], /structure differs/);

  const title = (value: string) =>
    spawnSync(process.execPath, ["scripts/check-subject.mts"], {
      cwd,
      env: { ...process.env, PR_TITLE: value },
    }).status;
  assert.equal(title("Merge branch"), 1);
  assert.equal(title("ci(repo): Add workflow checks"), 0);
  assert.equal(title(`fix(api): A${"x".repeat(89)}`), 0);
  assert.equal(title(`fix(api): A${"x".repeat(90)}`), 1);
  process.stdout.write("Git hooks passed.\n");
} finally {
  rmSync(cwd, { force: true, maxRetries: 3, recursive: true });
}
