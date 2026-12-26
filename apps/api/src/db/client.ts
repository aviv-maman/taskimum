import { readFileSync } from "node:fs";
import { checkServerIdentity } from "node:tls";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { type ApiEnv, EnvironmentError, keyFingerprint } from "../config/env.ts";
import { verifyPermissions } from "./permissions.ts";
import { statementTimeout } from "./request.ts";

type Database = {
  check(signal: AbortSignal): Promise<void>;
  close: () => Promise<void>;
  db: PostgresJsDatabase & { $client: postgres.Sql };
  initialize(): Promise<void>;
};

type Connection = ApiEnv["connection"];

export function sslOptions({
  host,
  tls,
  caFile,
}: Connection): false | import("node:tls").ConnectionOptions {
  if (!tls) return false;

  return {
    checkServerIdentity: (_name, certificate) => checkServerIdentity(host, certificate),
    rejectUnauthorized: true,
    ...(caFile ? { ca: readFileSync(caFile) } : {}),
  };
}

export function connectDatabase(
  settings: Connection,
  application: "taskimum-api" | "taskimum-tests" | "taskimum-migrations",
  max = 1,
): postgres.Sql {
  const { host, port, username, password, database, target } = settings;
  const migrating = application === "taskimum-migrations";

  return postgres({
    database,
    host,
    password,
    port,
    username,
    ...(target ? { target_session_attrs: target } : {}),
    connect_timeout: 5,
    connection: {
      application_name: application,
      ...(migrating
        ? {}
        : {
            idle_in_transaction_session_timeout: 60_000,
            lock_timeout: 5_000,
            statement_timeout: statementTimeout,
          }),
    },
    idle_timeout: 10,
    max,
    min: 0,
    // PostgreSQL notices may contain SQL or data.
    onnotice: () => {},
    queue_timeout: 5,
    ...(migrating ? {} : { query_timeout: 37 }),
    ssl: sslOptions(settings),
  });
}

export async function verifyIdentity(sql: postgres.ISql, expected: Connection): Promise<void> {
  const [identity] =
    await sql`select current_database() as db, current_user as role, current_setting('is_superuser') as elevated`;
  if (
    identity?.db !== expected.database ||
    identity.role !== expected.username ||
    identity.elevated !== "off"
  ) {
    throw new Error("Unexpected PostgreSQL database or privileges");
  }
}

export function createDatabase(env: ApiEnv): Database {
  const sql = connectDatabase(
    env.connection,
    env.NODE_ENV === "test" ? "taskimum-tests" : "taskimum-api",
    env.DATABASE_POOL_MAX,
  );

  return {
    async check(signal: AbortSignal): Promise<void> {
      await sql`select 1`.signal(signal);
    },
    close: () => sql.end(),
    db: drizzle({ client: sql }),
    async initialize(): Promise<void> {
      await sql.begin("read only", async (tx) => {
        await verifyIdentity(tx, env.connection);
        await verifyPermissions(tx, env.connection.database);
        const state = await tx`select id, key_fingerprint, maintenance_started_at,
          not pg_is_in_recovery() as primary_server from authentication_key_state`;
        const row = state[0];
        if (
          state.length !== 1 ||
          row?.id !== 1 ||
          row.primary_server !== true ||
          row.maintenance_started_at !== null ||
          !Buffer.isBuffer(row.key_fingerprint) ||
          !row.key_fingerprint.equals(keyFingerprint(env))
        ) {
          throw new EnvironmentError("Authentication key state unavailable or inconsistent");
        }
      });
    },
  };
}
