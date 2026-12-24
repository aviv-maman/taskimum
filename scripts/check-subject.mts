import { readFileSync } from "node:fs";

const path = process.argv[2];
const subject = path
  ? (readFileSync(path, "utf8").split(/\r?\n/, 1)[0] ?? "")
  : (process.env.PR_TITLE ?? "");
const generated = /^(?:Merge|Revert|fixup!|squash!|amend!) /;
const format =
  /^(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)\([a-z0-9]+(?:-[a-z0-9]+)*\)!?: [A-Z].*$/u;

if (
  !(path && generated.test(subject)) &&
  (!format.test(subject) ||
    [...subject].length > 100 ||
    subject.trimEnd() !== subject ||
    subject.endsWith("."))
) {
  process.stderr.write(
    "Use type(scope): Description with a lowercase kebab-case scope, uppercase initial, no final period and at most 100 characters.\n" +
      "Examples: feat(tasks): Add recurring tasks, fix(api)!: Rename endpoint\n" +
      "Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert\n",
  );
  process.exitCode = 1;
}
