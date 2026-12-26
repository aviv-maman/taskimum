import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { parseEnv } from "node:util";
import { z } from "zod";

type Connection = {
  readonly caFile: string | undefined;
  readonly database: "taskimum" | "taskimum_test";
  readonly host: string;
  readonly password: string;
  readonly port: number;
  readonly target: "primary" | "read-write" | null;
  readonly tls: boolean;
  readonly username: string;
};

const logLevel = z.enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"]);
const mode = z.enum(["development", "test", "production"]);
const database = {
  DATABASE_SSL: z.enum(["true", "false"]).optional(),
  DATABASE_SSL_CA_FILE: z.string().optional(),
};
const databaseUrl = z.string().min(1);
const port = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535));
const hostname = z
  .hostname()
  .refine((value) => !isIP(value) && !/^[.\d]+$/.test(value), "expected a DNS hostname");
const sender = z.string().transform((value, ctx) => {
  const match = /^(?:([A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*) <([^<>]+)>|([^<>]+))$/.exec(value);
  const address = match?.[2] ?? match?.[3] ?? "";
  if (!z.email().safeParse(address).success || address.length > 254 || address.indexOf("@") > 64) {
    ctx.addIssue({ code: "custom", message: "expected a single sender mailbox" });

    return z.NEVER;
  }

  return { address, name: match?.[1] ?? "" };
});
const secret = z
  .string()
  .length(44)
  .transform((value, ctx) => {
    const bytes = Buffer.from(value, "base64");
    if (bytes.length !== 32 || bytes.toString("base64") !== value) {
      ctx.addIssue({ code: "custom", message: "expected canonical Base64 of 32 bytes" });

      return z.NEVER;
    }

    return bytes;
  });
const keys = z.object({ OTP_HMAC_SECRET: secret, OTP_RATE_LIMIT_SECRET: secret });
export type AuthKeys = z.infer<typeof keys>;

export function keyFingerprint(keys: AuthKeys): Buffer {
  return createHash("sha256")
    .update("taskimum.auth-keys.v1\0")
    .update(keys.OTP_HMAC_SECRET)
    .update(keys.OTP_RATE_LIMIT_SECRET)
    .digest();
}

function requireIndependentKeys(keys: AuthKeys): void {
  if (keys.OTP_HMAC_SECRET.equals(keys.OTP_RATE_LIMIT_SECRET))
    throw new EnvironmentError("OTP_HMAC_SECRET and OTP_RATE_LIMIT_SECRET must differ");
}

export function initializationKeys(mode: "development" | "test" | "production"): AuthKeys {
  const source =
    mode === "production" || process.env.CI === "true"
      ? process.env
      : parseEnv(
          readFileSync(
            new URL(mode === "test" ? "../../.env.test" : "../../.env", import.meta.url),
            "utf8",
          ),
        );
  if (source.NODE_ENV !== mode) throw new EnvironmentError("Incorrect key environment");
  const result = keys.safeParse(source);
  if (!result.success)
    throw new EnvironmentError("Missing or invalid OTP_HMAC_SECRET or OTP_RATE_LIMIT_SECRET");
  requireIndependentKeys(result.data);

  return result.data;
}

const environment = z
  .object({
    ...database,
    ...keys.shape,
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
    EMAIL_FROM: sender.optional(),
    GIT_COMMIT_SHA: z
      .string()
      .regex(/^[a-f\d]{40}$/i)
      .optional(),
    HOST: z
      .string()
      .refine((value) => isIP(value) !== 0, "expected an IP address")
      .default("127.0.0.1"),
    // Owner validation depends on the stored owner, checked under the setup lock.
    INITIAL_OWNER_EMAIL: z.string().optional(),
    INITIAL_REGISTRATION_MODE: z.enum(["open", "disabled"]).optional(),
    LOG_LEVEL: logLevel.optional(),
    NODE_ENV: mode.default("development"),
    PORT: port.default(8000),
    SECURITY_EVENT_RETENTION_DAYS: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.int().min(1).max(365))
      .default(30),
    SMTP_HOST: z.union([z.ipv4(), z.ipv6(), hostname]).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    SMTP_PORT: port.optional(),
    SMTP_SECURE: z.enum(["true", "false"]).optional(),
    SMTP_TLS_SERVERNAME: hostname.optional(),
    SMTP_USER: z.string().trim().min(1).optional(),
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
  EMAIL_FROM: "single sender mailbox",
  GIT_COMMIT_SHA: "40 hexadecimal digits",
  HOST: "IP address",
  INITIAL_OWNER_EMAIL: "initial owner mailbox",
  INITIAL_REGISTRATION_MODE: "open or disabled",
  LOG_LEVEL: logLevel.options.join(", "),
  NODE_ENV: "development, test or production",
  OTP_HMAC_SECRET: "canonical Base64 of 32 bytes",
  OTP_RATE_LIMIT_SECRET: "canonical Base64 of 32 bytes",
  PORT: "integer from 1 to 65535",
  SECURITY_EVENT_RETENTION_DAYS: "integer from 1 to 365",
  SMTP_HOST: "DNS hostname or IP address",
  SMTP_PASSWORD: "SMTP password",
  SMTP_PORT: "integer from 1 to 65535",
  SMTP_SECURE: "true or false",
  SMTP_TLS_SERVERNAME: "DNS hostname",
  SMTP_USER: "SMTP username",
};

function emailSettings(env: z.infer<typeof environment>): EmailSettings {
  const production = env.NODE_ENV === "production";
  const localPort = env.NODE_ENV === "test" ? 1026 : 1025;
  const host = env.SMTP_HOST ?? (production ? undefined : "127.0.0.1");
  const port = env.SMTP_PORT ?? (production ? 587 : localPort);
  const secure = env.SMTP_SECURE === undefined ? port === 465 : env.SMTP_SECURE === "true";
  const from =
    env.EMAIL_FROM ??
    (production ? undefined : { address: "noreply@taskimum.local", name: "Taskimum" });
  if (!host || !from) throw new EnvironmentError("SMTP_HOST and EMAIL_FROM required in production");
  if (
    !production &&
    (host !== "127.0.0.1" ||
      (env.NODE_ENV === "test" && port !== 1026) ||
      (env.NODE_ENV === "test" && (env.SMTP_PASSWORD || env.SMTP_USER)))
  )
    throw new EnvironmentError("Use loopback Mailpit and omit credentials in tests");
  if (
    (production && (!env.SMTP_PASSWORD || !env.SMTP_USER)) ||
    Boolean(env.SMTP_PASSWORD) !== Boolean(env.SMTP_USER)
  )
    throw new EnvironmentError("SMTP_USER and SMTP_PASSWORD required together");
  if ((port === 465 && !secure) || (port === 587 && secure))
    throw new EnvironmentError("SMTP_SECURE conflicts with SMTP_PORT");
  if ((production || secure) && isIP(host) && !env.SMTP_TLS_SERVERNAME)
    throw new EnvironmentError("SMTP_TLS_SERVERNAME required for TLS with an IP address");
  if (env.SMTP_TLS_SERVERNAME && (!isIP(host) || !(production || secure)))
    throw new EnvironmentError("SMTP_TLS_SERVERNAME requires TLS with an IP address");

  return {
    from,
    host,
    port,
    requireTLS: production && !secure,
    secure,
    ...(env.SMTP_USER && env.SMTP_PASSWORD
      ? { auth: { pass: env.SMTP_PASSWORD, user: env.SMTP_USER } }
      : {}),
    ...(env.SMTP_TLS_SERVERNAME ? { tls: { servername: env.SMTP_TLS_SERVERNAME } } : {}),
  };
}
export type EmailSettings = {
  from: { address: string; name: string };
  host: string;
  port: number;
  requireTLS: boolean;
  secure: boolean;
  auth?: { pass: string; user: string };
  tls?: { servername: string };
};

export function testSettings(): NodeJS.Dict<string> {
  const source = process.env.CI === "true" ? process.env : localDatabaseEnv(".env.test");
  if (source.NODE_ENV !== "test") throw new EnvironmentError("Expected NODE_ENV=test");

  return source;
}

function runtimeSettings(): NodeJS.ProcessEnv {
  if (process.env.NODE_ENV !== "test") return process.env;
  const source = testSettings();

  // Playwright supplies both addresses when running the browser servers on custom ports.
  return {
    ...source,
    APP_URL: process.env.APP_URL ?? source.APP_URL,
    PORT: process.env.PORT ?? source.PORT,
  };
}

export function readEnv(source: NodeJS.ProcessEnv = runtimeSettings()): ApiEnv {
  if (source.MIGRATION_DATABASE_URL !== undefined) {
    throw new EnvironmentError("Remove MIGRATION_DATABASE_URL from the API environment");
  }
  const values = Object.fromEntries(
    apiVariableNames.map((key) => [
      key,
      key === "SECURITY_EVENT_RETENTION_DAYS" ? source[key] : source[key] || undefined,
    ]),
  );
  if (!source.GIT_COMMIT_SHA?.trim()) values.GIT_COMMIT_SHA = undefined;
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
  requireIndependentKeys(env);
  const {
    DATABASE_URL,
    SMTP_PASSWORD,
    SMTP_HOST,
    SMTP_PORT,
    SMTP_SECURE,
    SMTP_TLS_SERVERNAME,
    SMTP_USER,
    EMAIL_FROM,
    ...settings
  } = env;

  return {
    ...settings,
    connection: parseConnection(env, DATABASE_URL, "app"),
    INITIAL_REGISTRATION_MODE:
      env.INITIAL_REGISTRATION_MODE ?? (env.NODE_ENV === "production" ? "disabled" : "open"),
    LOG_LEVEL: env.LOG_LEVEL ?? (env.NODE_ENV === "test" ? "silent" : "info"),
    smtp: emailSettings(env),
  };
}

export type ApiEnv = Omit<
  z.infer<typeof environment>,
  "DATABASE_URL" | "EMAIL_FROM" | "LOG_LEVEL" | "INITIAL_REGISTRATION_MODE" | `SMTP_${string}`
> & {
  connection: Connection;
  INITIAL_REGISTRATION_MODE: "open" | "disabled";
  LOG_LEVEL: z.infer<typeof logLevel>;
  smtp: EmailSettings;
};

export class EnvironmentError extends Error {}

const migration = z.object({ ...database, MIGRATION_DATABASE_URL: databaseUrl, NODE_ENV: mode });
export const migrationVariableNames = migration.keyof().options;

export function readMigrationEnv(source: NodeJS.ProcessEnv): {
  connection: Connection;
  variables: z.infer<typeof migration>;
} {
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

export function migrationSettings(
  command: "push" | "migrate" | "migrate-test",
): ReturnType<typeof readMigrationEnv> {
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
export function localDatabaseEnv(
  file: ".env.test" | ".env.migration" | ".env.test.migration",
): NodeJS.Dict<string> {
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
): Connection {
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
