import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { parseEnv } from "node:util";
import { z } from "zod";

const logLevel = z.enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"]);
const mode = z.enum(["development", "test", "production"]);
const database = {
  DATABASE_SSL: z.enum(["true", "false"]).optional(),
  DATABASE_SSL_CA_FILE: z.string().optional(),
};
const databaseUrl = z.string().min(1);

const environment = z
  .object({
    ...database,
    APP_URL: z
      .string()
      .regex(/^https?:\/\/[^/?#@\\\s]+\/?$/)
      .pipe(z.url({ protocol: /^https?$/ }))
      .transform((value) => new URL(value).origin),
    DATABASE_POOL_MAX: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.int().positive())
      .default(10),
    DATABASE_URL: databaseUrl,
    GIT_COMMIT_SHA: z
      .string()
      .regex(/^[a-f\d]{40}$/i)
      .optional(),
    HOST: z
      .string()
      .refine((value) => isIP(value) !== 0, "expected an IP address")
      .default("127.0.0.1"),
    LOG_LEVEL: logLevel.optional(),
    NODE_ENV: mode.default("development"),
    PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535)).default(8000),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && !env.APP_URL.startsWith("https://")) {
      ctx.addIssue({ code: "custom", message: "HTTPS required in production", path: ["APP_URL"] });
    }
    if (env.NODE_ENV !== "production" && env.HOST !== "127.0.0.1") {
      ctx.addIssue({ code: "custom", message: "use 127.0.0.1 locally", path: ["HOST"] });
    }
  });

export const apiVariableNames = environment.keyof().options;

const expectations: Record<keyof typeof environment.shape, string> = {
  APP_URL: "HTTP or HTTPS origin without credentials, path, query or fragment",
  DATABASE_POOL_MAX: "positive integer",
  DATABASE_SSL: "true or false",
  DATABASE_SSL_CA_FILE: "CA file path",
  DATABASE_URL: "PostgreSQL connection URL",
  GIT_COMMIT_SHA: "40 hexadecimal digits",
  HOST: "IP address",
  LOG_LEVEL: logLevel.options.join(", "),
  NODE_ENV: "development, test or production",
  PORT: "integer from 1 to 65535",
};

export function testSettings() {
  const source = process.env.CI === "true" ? process.env : localDatabaseEnv(".env.test");
  if (source.NODE_ENV !== "test") throw new EnvironmentError("Expected NODE_ENV=test");
  return source;
}

function runtimeSettings() {
  if (process.env.NODE_ENV !== "test") return process.env;
  const source = testSettings();
  // Playwright supplies both addresses when running the browser servers on custom ports.
  return {
    ...source,
    APP_URL: process.env.APP_URL ?? source.APP_URL,
    PORT: process.env.PORT ?? source.PORT,
  };
}

export function readEnv(source: NodeJS.ProcessEnv = runtimeSettings()) {
  if (source.MIGRATION_DATABASE_URL !== undefined) {
    throw new EnvironmentError("Remove MIGRATION_DATABASE_URL from the API environment");
  }
  const values = Object.fromEntries(apiVariableNames.map((key) => [key, source[key] || undefined]));
  const result = environment.safeParse(values);
  if (!result.success) {
    const issues = new Set<string>();
    for (const issue of result.error.issues) {
      const key = apiVariableNames.find((name) => name === issue.path[0]);
      if (!key) continue;
      // Only our own fixed messages are safe to print. Zod can include input in diagnostics.
      const reason = issue.code === "custom" ? issue.message : `expected ${expectations[key]}`;
      issues.add(`${key} (${values[key] === undefined ? "required" : reason})`);
    }
    throw new EnvironmentError(`Invalid API environment: ${[...issues].join(", ")}`);
  }
  const env = result.data;
  const { DATABASE_URL, ...settings } = env;
  return {
    ...settings,
    connection: parseConnection(env, DATABASE_URL, "app"),
    LOG_LEVEL: env.LOG_LEVEL ?? (env.NODE_ENV === "test" ? "silent" : "info"),
  };
}

export type ApiEnv = ReturnType<typeof readEnv>;

export class EnvironmentError extends Error {}

const migration = z.object({ ...database, MIGRATION_DATABASE_URL: databaseUrl, NODE_ENV: mode });
export const migrationVariableNames = migration.keyof().options;

export function readMigrationEnv(source: NodeJS.ProcessEnv) {
  if (source.DATABASE_URL !== undefined)
    throw new EnvironmentError("Keep DATABASE_URL out of migration settings");
  const result = migration.safeParse(
    Object.fromEntries(migrationVariableNames.map((key) => [key, source[key] || undefined])),
  );
  if (!result.success) {
    throw new EnvironmentError(
      `Missing or invalid migration settings: ${result.error.issues.map((i) => i.path[0]).join(", ")}`,
    );
  }
  const env = result.data;
  return {
    connection: parseConnection(env, env.MIGRATION_DATABASE_URL, "migrator"),
    variables: env,
  };
}

export function migrationSettings(command: "push" | "migrate" | "migrate-test") {
  const testing = command === "migrate-test";
  const deployed = process.env.NODE_ENV === "production" || process.env.CI === "true";
  if (command === "push" && deployed) throw new EnvironmentError("Push requires local development");
  const settings = readMigrationEnv(
    deployed ? process.env : localDatabaseEnv(testing ? ".env.test.migration" : ".env.migration"),
  );
  if (
    settings.variables.NODE_ENV !== (testing ? "test" : deployed ? "production" : "development")
  ) {
    throw new EnvironmentError("Incorrect NODE_ENV for database command");
  }
  return settings;
}

// Read only the selected file. Node's --env-file otherwise gives inherited values precedence.
export function localDatabaseEnv(file: ".env.test" | ".env.migration" | ".env.test.migration") {
  // Playwright runs from the workspace root. Database commands run from apps/api.
  const local = parseEnv(readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"));
  for (const key of [
    "NODE_ENV",
    "DATABASE_URL",
    "MIGRATION_DATABASE_URL",
    "DATABASE_SSL",
    "DATABASE_SSL_CA_FILE",
  ]) {
    if (process.env[key] !== undefined && local[key] !== process.env[key]) {
      throw new EnvironmentError(`Conflicting inherited setting: ${key}`);
    }
  }
  return local;
}

function parseConnection(
  env: z.infer<typeof migration> | z.infer<typeof environment>,
  value: string,
  role: "app" | "migrator",
) {
  const key = role === "app" ? "DATABASE_URL" : "MIGRATION_DATABASE_URL";
  const invalid = new EnvironmentError(`Invalid ${key} for ${env.NODE_ENV}`);
  if (!/^postgres(?:ql)?:\/\/[^/\\\s?#]+\/[^/?#\\\s]+(?:\?[^#\s]*)?$/.test(value)) throw invalid;
  let url: URL;
  let password: string;
  try {
    url = new URL(value);
    password = decodeURIComponent(url.password);
  } catch {
    throw invalid;
  }
  const database = env.NODE_ENV === "test" ? "taskimum_test" : "taskimum";
  const username = `${database}_${role}`;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const local = ["localhost", "127.0.0.1", "::1"].includes(host);
  const port = Number(url.port || 5432);
  if (
    url.username !== username ||
    url.pathname !== `/${database}` ||
    !password ||
    password.includes("\0") ||
    !port ||
    !host ||
    /[% ,]/.test(host) ||
    (!local && env.NODE_ENV !== "production")
  )
    throw invalid;
  // Pass only supported options explicitly. A second host, role or TLS policy must never override the URL.
  const target = url.searchParams.get("target_session_attrs");
  if (
    [...url.searchParams].length > (target === null ? 0 : 1) ||
    (target !== null && target !== "read-write" && target !== "primary")
  )
    throw invalid;
  const tls =
    env.DATABASE_SSL === undefined ? env.NODE_ENV === "production" : env.DATABASE_SSL === "true";
  if (!tls && (!local || env.DATABASE_SSL_CA_FILE))
    throw new EnvironmentError("DATABASE_SSL must be true for this connection");
  return {
    caFile: env.DATABASE_SSL_CA_FILE,
    database,
    host,
    password,
    port,
    target,
    tls,
    username,
  } as const;
}
