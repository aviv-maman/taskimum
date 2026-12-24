import { defineConfig } from "drizzle-kit";
import { readMigrationEnv } from "./src/config/env.ts";
import { sslOptions } from "./src/db/client.ts";

const schema = {
  dialect: "postgresql",
  out: "./src/db/migrations",
  schema: "./src/db/schema/*.ts",
  strict: true,
  verbose: true,
} as const;

function config() {
  if (!process.argv.includes("push")) return defineConfig(schema);
  if (process.argv.slice(2).join(" ") !== "push" || !process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("Run pnpm db:push interactively without extra arguments");
  }
  const { connection: settings, variables } = readMigrationEnv(process.env);
  if (variables.NODE_ENV !== "development" || process.env.CI === "true") {
    throw new Error("Push requires local development");
  }
  const { database, username, password, host, port } = settings;
  return defineConfig({
    ...schema,
    dbCredentials: { database, host, password, port, ssl: sslOptions(settings), user: username },
  });
}

export default config();
