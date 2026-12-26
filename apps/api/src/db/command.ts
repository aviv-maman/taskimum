import { spawnSync } from "node:child_process";
import { devNull } from "node:os";
import { fileURLToPath } from "node:url";
import {
  EnvironmentError,
  initializationKeys,
  keyFingerprint,
  migrationSettings,
} from "../config/env.ts";
import { connectDatabase, verifyIdentity } from "./client.ts";
import { MigrationError, migrate } from "./migrate.ts";
import { provision, verifyDefaults } from "./permissions.ts";

function runKit(args: string[], settings: NodeJS.ProcessEnv = {}): void {
  const bin = fileURLToPath(new URL("./bin.cjs", import.meta.resolve("drizzle-kit")));
  // Kit bundles dotenv/config. Keep the running API's .env out of its migration process.
  const child = spawnSync(process.execPath, [bin, ...args], {
    env: { ...process.env, ...settings, DOTENV_CONFIG_PATH: devNull, TEST_CONFIG_PATH_PREFIX: "" },
    stdio: "inherit",
  });
  if (child.status !== 0) throw new MigrationError("Drizzle Kit command failed");
}

async function run(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if ((command === "init-keys" || command === "init-keys-test") && !args.length) {
    const { connection, variables } = migrationSettings(
      command === "init-keys-test" ? "migrate-test" : "migrate",
    );
    const fingerprint = keyFingerprint(initializationKeys(variables.NODE_ENV));
    const client = connectDatabase(connection, "taskimum-migrations");
    try {
      await client.begin(async (tx) => {
        await verifyIdentity(tx, connection);
        const rows = await tx`insert into authentication_key_state(id,key_fingerprint,updated_at)
          select 1,${fingerprint},clock_timestamp() where not pg_is_in_recovery()
          and not exists (select 1 from application_settings)
          and not exists (select 1 from users) returning id`;
        if (rows.length !== 1)
          throw new EnvironmentError("Expected a new installation on the primary");
      });
    } finally {
      await client.end();
    }

    return;
  }
  if (command === "generate") {
    if (args.length !== 1 || !/^--name=[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args[0] ?? "")) {
      throw new EnvironmentError(
        "Supply one migration name, for example --name=add-registration-mode",
      );
    }

    return runKit(["generate", ...args]);
  }
  if (command === "permissions" || command === "permissions-test") {
    const [phase] = args;
    if (args.length !== 1 || (phase !== "prepare" && phase !== "apply"))
      throw new EnvironmentError("Expected prepare or apply");
    const { connection } = migrationSettings(
      command === "permissions-test" ? "migrate-test" : "migrate",
    );
    const client = connectDatabase(connection, "taskimum-migrations");
    try {
      return await provision(client, connection.database, phase);
    } finally {
      await client.end();
    }
  }
  if (args.length || (command !== "push" && command !== "migrate" && command !== "migrate-test")) {
    throw new EnvironmentError("Invalid database command or unexpected arguments");
  }
  if (command === "push" && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new EnvironmentError("Database push requires interactive confirmation");
  }
  const { connection: settings, variables } = migrationSettings(command);
  const client = connectDatabase(settings, "taskimum-migrations");
  try {
    const session = await client.reserve();
    try {
      await verifyIdentity(session, settings);
      await verifyDefaults(session, settings.database);
      if (command !== "push") return await migrate(session, "./src/db/migrations");
    } finally {
      session.release();
    }
  } finally {
    await client.end();
  }
  process.stdout.write(
    `Development database ${settings.database} at ${settings.host}:${settings.port}\n`,
  );
  // Use the preflight snapshot even if .env.migration changes while Kit starts.
  runKit(["push"], {
    ...variables,
    PGAPPNAME: "taskimum-migrations",
    PGTARGETSESSIONATTRS: settings.target ?? undefined,
  });
}

run().catch((error: unknown) => {
  const message =
    error instanceof EnvironmentError || error instanceof MigrationError
      ? error.message
      : "Database command failed. Check the environment file, connection, privileges and migration files.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
