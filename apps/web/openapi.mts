import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@hey-api/openapi-ts";

const directory = "src/lib/api/generated";
const filename = "types.gen.ts";
const output = join(directory, filename);
mkdirSync("../../.tmp-review", { recursive: true });
const temp = mkdtempSync("../../.tmp-review/api-types-");

try {
  await createClient({
    input: "../api/openapi.json",
    output: { indexFile: false, path: temp },
    plugins: ["@hey-api/typescript"],
  });
  if (readdirSync(temp).join() !== filename) throw new Error("Expected a single API types file");
  const types = readFileSync(join(temp, filename), "utf8");
  if (process.argv.includes("--check")) {
    if (readdirSync(directory).join() !== filename || readFileSync(output, "utf8") !== types) {
      throw new Error("Stale API types. Run pnpm api:types and remove obsolete generated files");
    }
  } else {
    mkdirSync(directory, { recursive: true });
    writeFileSync(output, types);
  }
} finally {
  rmSync(temp, { force: true, recursive: true });
}
