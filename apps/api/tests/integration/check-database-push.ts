import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import postgres from "postgres";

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
  ]) {
    copyFileSync(file, join(cwd, file));
  }
  copyFileSync("tests/integration/push-terminal.ts", join(cwd, "push-terminal.ts"));
  writeFileSync(
    join(cwd, "src/db/schema/example.ts"),
    `import { pgEnum } from "drizzle-orm/pg-core";
export const example = pgEnum("example", ["one", "two"]);\n`,
  );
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
    await admin`create database taskimum`;
  } finally {
    await admin.end();
  }
  const sql = postgres({ ...options, database: "taskimum" });
  try {
    const hasEnum = async () =>
      (await sql`select to_regtype('public.example') is not null as present`)[0]?.present;
    push("no-terminal", 1);
    push("connection-error", 1);
    assert(push("yes", 1).includes("42501")); // No CREATE privilege yet.
    assert.equal(await hasEnum(), false);
    await sql`grant create on schema public to taskimum_migrator`;
    for (const key of ["return", "escape"] as const) {
      assert(push(key, 0).includes("CREATE TYPE"));
      assert.equal(await hasEnum(), false, `${key} created the enum`);
    }
    push("yes", 0);
    assert.equal(await hasEnum(), true);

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
