import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import postgres from "postgres";
import { keyFingerprint, readEnv } from "../../src/config/env.ts";
import { createDatabase } from "../../src/db/client.ts";

// Run from apps/api. Never use the installed service or the developer's environment files.
const bin =
  process.argv[2] ?? (process.platform === "win32" ? "C:/Program Files/PostgreSQL/19/bin" : "");
const host = "127.0.0.1";
const probe = createServer();
await new Promise<void>((ready, reject) => probe.once("error", reject).listen(0, host, ready));
const address = probe.address();
assert(address && typeof address !== "string");
const { port } = address;
await new Promise<void>((done) => probe.close(() => done()));

const root = resolve(".tmp-review");
mkdirSync(root, { recursive: true });
const cwd = mkdtempSync(join(root, "push-"));
const password = randomBytes(32).toString("hex");
const adminPassword = randomBytes(32).toString("hex");
const appPassword = randomBytes(32).toString("hex");
const env = { ...process.env };
for (const name of Object.keys(env)) {
  if (/^(PG|DATABASE_|MIGRATION_|NODE_OPTIONS$|NODE_ENV$|CI$)/i.test(name)) delete env[name];
}

function pg(command: string, args: string[]) {
  // The Windows server inherits piped handles from pg_ctl and can keep spawnSync waiting.
  const result = spawnSync(join(bin, command), args, {
    cwd,
    env,
    stdio: "ignore",
    windowsHide: true,
  });
  assert.equal(result.status, 0, `${command} failed. Check the PostgreSQL binary directory.`);
}

function permissions(phase: "prepare" | "apply", expected = 0) {
  const child = spawnSync(process.execPath, ["src/db/command.ts", "permissions", phase], {
    cwd,
    encoding: "utf8",
    env,
    timeout: 15_000,
    windowsHide: true,
  });
  assert.equal(child.status, expected);
  assert(!(child.stdout + child.stderr).includes(password));
}

function push(
  key: "return" | "escape" | "yes" | "no-terminal" | "connection-error",
  expected: number,
) {
  const child = spawnSync(process.execPath, ["src/db/command.ts", "push"], {
    cwd,
    encoding: "utf8",
    env: {
      ...env,
      NODE_OPTIONS: key === "no-terminal" ? "" : "--import=./push-terminal.ts",
      PUSH_KEY: key,
    },
    timeout: 15_000,
    windowsHide: true,
  });
  const output = child.stdout + child.stderr;
  assert(!output.includes(password), "Push exposed credentials");
  if (key === "no-terminal") assert(output.includes("requires interactive confirmation"));
  else if (key === "connection-error") {
    assert(output.includes("Pulling schema from database"));
    assert(output.includes("Drizzle Kit command failed"));
    assert(!output.includes("No, abort"));
  } else {
    assert(output.includes(`taskimum at ${host}:${port}`));
    assert(output.includes("No, abort"), "Missing confirmation");
  }
  assert.equal(child.status, expected, `Unexpected exit code for ${key}`);
  return output;
}

const options = {
  host,
  max: 1,
  password: adminPassword,
  port,
  ssl: false,
  username: "postgres",
} as const;
let running = false;
try {
  mkdirSync(join(cwd, "src/db/schema"), { recursive: true });
  mkdirSync(join(cwd, "src/config"));
  for (const file of [
    "package.json",
    "drizzle.config.ts",
    "src/config/env.ts",
    "src/db/command.ts",
    "src/db/client.ts",
    "src/db/migrate.ts",
    "src/db/columns.ts",
    "src/db/permissions.ts",
    "src/db/request.ts",
    "src/db/schema-invariants.ts",
  ]) {
    copyFileSync(file, join(cwd, file));
  }
  copyFileSync("tests/integration/push-terminal.ts", join(cwd, "push-terminal.ts"));
  cpSync("src/db/schema", join(cwd, "src/db/schema"), { recursive: true });
  writeFileSync(
    join(cwd, ".env.migration"),
    `NODE_ENV=development\nMIGRATION_DATABASE_URL=postgresql://taskimum_migrator:${password}@${host}:${port}/taskimum?target_session_attrs=primary\n`,
    { mode: 0o600 },
  );

  writeFileSync(join(cwd, "password"), `${adminPassword}\n`, { mode: 0o600 });
  pg("initdb", [
    "-D",
    "data",
    "--no-sync",
    "-E",
    "UTF8",
    "--locale=C",
    "-U",
    "postgres",
    "-A",
    "scram-sha-256",
    "--pwfile=password",
  ]);
  rmSync(join(cwd, "password"));
  pg("pg_ctl", ["-D", "data", "-o", `-p ${port} -h ${host}`, "-l", "server.log", "-w", "start"]);
  running = true;
  const admin = postgres({ ...options, database: "postgres" });
  try {
    await admin.unsafe(`create role taskimum_migrator login password '${password}'`);
    await admin.unsafe(`create role taskimum_app login password '${appPassword}'`);
    await admin`create database taskimum`;
    await admin`revoke all on database taskimum from public`;
    await admin`grant connect on database taskimum to taskimum_app, taskimum_migrator`;
  } finally {
    await admin.end();
  }
  const sql = postgres({ ...options, database: "taskimum" });
  try {
    const hasEnum = async () =>
      (await sql`select to_regtype('public.registration_mode') is not null as present`)[0]?.present;
    push("no-terminal", 1);
    push("connection-error", 1);
    assert(push("yes", 1).includes("42501")); // No CREATE privilege yet.
    assert.equal(await hasEnum(), false);
    await sql`grant create on schema public to taskimum_migrator`;
    permissions("prepare");
    for (const key of ["return", "escape"] as const) {
      assert(push(key, 0).includes("CREATE TYPE"));
      assert.equal(await hasEnum(), false, `${key} created the enum`);
    }
    push("yes", 0);
    assert.equal(await hasEnum(), true);
    // Both the API and fresh permission command connections inherit these database defaults.
    await sql`alter database taskimum set IntervalStyle = 'iso_8601'`;
    await sql`alter database taskimum set quote_all_identifiers = on`;
    const settings = readEnv({
      APP_URL: "http://taskimum.localhost:3000",
      DATABASE_POOL_MAX: "1",
      DATABASE_URL: `postgresql://taskimum_app:${appPassword}@${host}:${port}/taskimum`,
      OTP_HMAC_SECRET: randomBytes(32).toString("base64"),
      OTP_RATE_LIMIT_SECRET: randomBytes(32).toString("base64"),
    });
    const database = createDatabase(settings);

    async function checkDisplay() {
      const [row] = await database.db.$client`select current_setting('IntervalStyle') as style,
        current_setting('quote_all_identifiers') as quoted`;
      assert.equal(row?.style, "iso_8601");
      assert.equal(row?.quoted, "on");
    }
    try {
      await assert.rejects(database.initialize(), /provisioning check failed/);
      permissions("apply");
      await assert.rejects(database.initialize(), /Authentication key state/);
      await sql`insert into authentication_key_state values (1,${keyFingerprint(settings)},null,clock_timestamp())`;
      await database.initialize();
      await sql`update authentication_key_state set maintenance_started_at=clock_timestamp() where id=1`;
      await assert.rejects(database.initialize(), /Authentication key state/);
      await sql`update authentication_key_state set maintenance_started_at=null,key_fingerprint=${randomBytes(32)} where id=1`;
      await assert.rejects(database.initialize(), /Authentication key state/);
      await sql`update authentication_key_state set key_fingerprint=${keyFingerprint(settings)} where id=1`;
      await database.initialize();
      await checkDisplay();
      // Each defect must fail independently, even with the correct column and grant matrix.
      for (const [damage, repair] of [
        [
          "alter table users alter column auth_version set default 1",
          "alter table users alter column auth_version set default 0",
        ],
        [
          "alter table workspaces drop constraint workspaces_slug_unique",
          "alter table workspaces add constraint workspaces_slug_unique unique(slug)",
        ],
      ] as const) {
        await sql.unsafe(damage);
        await assert.rejects(database.initialize(), /schema verification failed/);
        await checkDisplay();
        permissions("apply", 1);
        await sql.unsafe(repair);
        permissions("apply");
        await database.initialize();
      }
      // The excess privilege is inherited even though the application cannot SET ROLE.
      await sql`create role excess`;
      await sql`grant update on security_events to excess`;
      await sql`grant excess to taskimum_app with set false, inherit true`;
      await assert.rejects(database.initialize(), /provisioning check failed/);
      permissions("apply", 1);
      await sql`revoke excess from taskimum_app`;
      await database.initialize();
    } finally {
      await database.close();
      await sql`alter database taskimum reset IntervalStyle`;
      await sql`alter database taskimum reset quote_all_identifiers`;
    }

    await sql`create table sample (id integer)`;
    await sql`alter table sample owner to taskimum_migrator`;
    await sql`insert into sample values (1)`;
    for (const key of ["return", "escape"] as const) {
      assert(push(key, 0).includes("DATA LOSS"));
      assert.equal((await sql`select id from sample`)[0]?.id, 1);
    }
    push("yes", 0);
    assert.equal((await sql`select to_regclass('public.sample') as sample`)[0]?.sample, null);
  } finally {
    await sql.end();
  }
} finally {
  if (running) pg("pg_ctl", ["-D", "data", "-m", "fast", "-w", "stop"]);
  rmSync(cwd, { force: true, maxRetries: 4, recursive: true });
}
