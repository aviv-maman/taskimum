import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import {
  apiVariableNames,
  EnvironmentError,
  migrationVariableNames,
  readEnv,
  readMigrationEnv,
} from "../apps/api/src/config/env.ts";
import {
  readWebEnv,
  WebEnvironmentError,
  webVariableNames,
} from "../apps/web/src/lib/config/schema.mts";

const problems: string[] = [];
const guide = readFileSync("docs/planning/04-configuration.md", "utf8");

// Compare names, blank lines and standalone comments without printing private content.
function structure(file: string, text: string, names: readonly string[]): (string | null)[] {
  if (text.startsWith("\uFEFF") || text.includes("\r") || text.includes("\uFFFD")) {
    problems.push(`${file}: expected UTF-8 without BOM and LF line endings`);
  }
  if (!text.endsWith("\n") || text.endsWith("\n\n")) {
    problems.push(`${file}: expected one final newline`);
  }
  const seen = new Set<string>();

  return text
    .replace(/\n$/, "")
    .split("\n")
    .map((line, i) => {
      const location = `${file}:${i + 1}`;
      if (/\s$/.test(line)) problems.push(`${location}: trailing whitespace`);
      if (!line || line.startsWith("#")) {
        if (/^#\s*\w+\s*=/.test(line)) problems.push(`${location}: commented-out setting`);

        return line;
      }
      const assignment = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
      const key = names.find((name) => name === assignment?.[1]);
      if (!key) {
        problems.push(`${location}: invalid or unknown setting`);

        return null;
      }
      if (seen.has(key)) problems.push(`${location}: duplicate ${key}`);
      seen.add(key);
      const value = assignment?.[2] ?? "";
      if (!/^(?:[^#'"`]*|"[^"]*"|'[^']*'|`[^`]*`)$/.test(value)) {
        problems.push(`${location}: ${key} contains an inline comment or invalid quoting`);
      }

      return key;
    });
}

for (const file of [
  "apps/api/.env",
  "apps/api/.env.test",
  "apps/api/.env.migration",
  "apps/api/.env.test.migration",
  "apps/web/.env.local",
]) {
  const web = file === "apps/web/.env.local";
  const template = web ? "apps/web/.env.example" : `${file}.example`;
  const migration = file.endsWith(".migration");
  const names = web ? webVariableNames : migration ? migrationVariableNames : apiVariableNames;
  const example = readFileSync(template, "utf8");
  const expected = structure(template, example, names);
  for (const key of names) {
    if (!expected.includes(key)) problems.push(`${template}: missing ${key}`);
    if (!guide.includes(`\`${key}\``)) problems.push(`${template}: undocumented setting ${key}`);
  }
  try {
    const values = parseEnv(example);
    if (!web && values.NODE_ENV !== (file.includes(".test") ? "test" : "development"))
      problems.push(`${template}: incorrect NODE_ENV`);
    if (web) readWebEnv(values);
    else if (migration) readMigrationEnv(values);
    else {
      if (
        values.OTP_HMAC_SECRET !== "replace-with-independent-key" ||
        values.OTP_RATE_LIMIT_SECRET !== "replace-with-independent-key"
      )
        problems.push(`${template}: use placeholders for authentication keys`);
      readEnv({
        ...values,
        OTP_HMAC_SECRET: Buffer.alloc(32, 1).toString("base64"),
        OTP_RATE_LIMIT_SECRET: Buffer.alloc(32, 2).toString("base64"),
      });
    }
  } catch (error) {
    const reason =
      error instanceof EnvironmentError || error instanceof WebEnvironmentError
        ? error.message
        : "invalid example settings";
    problems.push(`${template}: ${reason}`);
  }
  const privateFile = resolve(process.argv[2] ?? ".", file);
  if (existsSync(privateFile)) {
    const actual = structure(file, readFileSync(privateFile, "utf8"), names);
    for (let i = 0; i < Math.max(expected.length, actual.length); i++) {
      if (actual[i] !== expected[i])
        problems.push(`${file}:${i + 1}: structure differs from ${template}`);
    }
  }
}
if (problems.length) {
  process.stderr.write(`${problems.join("\n")}\n`);
  process.exitCode = 1;
}
