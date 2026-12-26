import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrationSettings } from "../../src/config/env.ts";
import { connectDatabase, verifyIdentity } from "../../src/db/client.ts";
import { provision, verifyDefaults, verifyPermissions } from "../../src/db/permissions.ts";

// cspell:words savepoint tablename schemaname pkey
// Only the empty, freshly created integration database carries this independent probe.
assert.equal(process.env.CI, "true");
assert.equal(process.env.GITHUB_JOB, "integration");
const { connection } = migrationSettings("migrate-test");
const sql = connectDatabase(connection, "taskimum-migrations");
const database = connection.database;

const verify = () => sql.begin("read only", (tx) => verifyPermissions(tx, database));
const expected = readMigrationFiles({ migrationsFolder: "src/db/migrations" }).map((f) => [
  f.hash,
  f.folderMillis,
]);
assert(expected.length);

async function history(entries: typeof expected) {
  const rows =
    await sql`select hash,created_at from drizzle.__drizzle_migrations order by created_at`;
  assert.deepEqual(
    rows.map((r) => [r.hash, Number(r.created_at)]),
    entries,
  );
  assert.deepEqual(
    (await sql`select id from public.migration_probe`).map((r) => r.id),
    [1],
  );
}

try {
  await verifyIdentity(sql, connection);
  assert.equal(sql.options.query_timeout, 0);
  await history(expected);
  await verify();
  await sql`set IntervalStyle = 'iso_8601'`;
  await sql`set quote_all_identifiers = on`;
  await provision(sql, database, "apply");
  await verify();
  const [display] = await sql`select current_setting('IntervalStyle') as style,
      current_setting('quote_all_identifiers') as quoted`;
  assert.equal(display?.style, "iso_8601");
  assert.equal(display?.quoted, "on");
  await sql`reset IntervalStyle`;
  await sql`reset quote_all_identifiers`;
  const indexes = await sql`select tablename, count(*)::int as total from pg_indexes
    where schemaname='public' and tablename <> 'migration_probe' group by tablename`;
  assert.deepEqual(Object.fromEntries(indexes.map((row) => [row.tablename, row.total])), {
    application_settings: 1,
    authentication_key_state: 1,
    otp_limits: 2,
    recovery_codes: 3,
    security_events: 3,
    sessions: 4,
    users: 2,
    verifications: 3,
    workspaces: 3,
  });
  await sql`alter default privileges grant update on tables to taskimum_test_app`;
  await sql`alter default privileges in schema public grant delete on tables to public`;
  await assert.rejects(verifyDefaults(sql, database));
  await provision(sql, database, "prepare");
  await sql`grant update on public.security_events to taskimum_test_app`;
  await sql`grant delete on public.users to public`;
  await sql`grant usage on schema drizzle to taskimum_test_app`;
  await assert.rejects(provision(sql, database, "apply"));
  // The failed verification must roll back even the otherwise correct revocations.
  const [access] =
    await sql`select has_table_privilege('taskimum_test_app','public.users','DELETE') as excess`;
  assert.equal(access?.excess, true);
  await sql`revoke usage on schema drizzle from taskimum_test_app`;
  await provision(sql, database, "apply");
  await provision(sql, database, "apply");
  await sql.begin(async (tx) => {
    await tx`alter table public.users alter column auth_version type integer`;
    await assert.rejects(verifyPermissions(tx, database), /provisioning check failed/);
    await tx.rollback();
  });
  // Roll back each mutation so a prior defect cannot mask a missed invariant.
  for (const damage of [
    "alter table users alter column auth_version set default 1",
    "alter table workspaces drop constraint workspaces_slug_unique",
    "alter table security_events drop constraint security_events_pkey",
    `alter table sessions drop constraint sessions_user_id_users_id_fk,
       add constraint sessions_user_id_users_id_fk foreign key(user_id) references users(id) on delete restrict`,
    `alter table sessions drop constraint sessions_digest,
       add constraint sessions_digest check(octet_length(token_digest) > 0)`,
    `alter table sessions drop constraint sessions_digest,
       add constraint sessions_digest check(octet_length(token_digest) = 32) not valid`,
    `drop index sessions_user_id_idx;
       create index sessions_user_id_idx on sessions(expires_at)`,
    "alter type registration_mode rename value 'open' to 'other'",
  ]) {
    await sql.begin(async (tx) => {
      await tx.unsafe(damage).simple();
      await assert.rejects(verifyPermissions(tx, database), /schema verification failed/);
      await tx.rollback();
    });
  }
  await verify();
  await sql.begin(async (tx) => {
    for (const table of [
      "application_settings",
      "authentication_key_state",
      "workspaces",
      "sessions",
      "recovery_codes",
      "verifications",
      "otp_limits",
      "security_events",
      "users",
    ]) {
      const name = tx(`public.${table}`);
      await tx`lock table ${name} in access exclusive mode`;
      assert.equal((await tx`select 1 from ${name} limit 1`).length, 0);
      await tx`drop table ${name} restrict`;
    }
    await tx`drop type public.registration_mode restrict`;
    await tx`delete from drizzle.__drizzle_migrations`;
  });
  await history([]);
  await assert.rejects(verify());
  for (let n = 0; n < 2; n++) {
    execFileSync(process.execPath, ["src/db/command.ts", "migrate-test"], { stdio: "inherit" });
    await history(expected);
    if (n === 0) {
      await assert.rejects(verify());
      await provision(sql, database, "apply");
    }
    await verify();
  }
  // The migrator owns the key singleton. Test its checks without initializing real keys.
  await sql.begin(async (tx) => {
    const fingerprint = Buffer.alloc(32);
    await assert.rejects(
      tx.savepoint(async (s) => {
        await s`insert into authentication_key_state(id,key_fingerprint,updated_at) values(2,${fingerprint},now())`;
      }),
      { code: "23514" },
    );
    await assert.rejects(
      tx.savepoint(async (s) => {
        await s`insert into authentication_key_state(id,key_fingerprint,updated_at) values(1,'x',now())`;
      }),
      { code: "23514" },
    );
    await tx`insert into authentication_key_state(id,key_fingerprint,updated_at) values(1,${fingerprint},now())`;
    await assert.rejects(
      tx.savepoint(async (s) => {
        await s`insert into authentication_key_state(id,key_fingerprint,updated_at) values(1,${fingerprint},now())`;
      }),
      { code: "23505" },
    );
    await tx.rollback();
  });
  process.stdout.write("Permission rollback, schema reversal and migration history passed.\n");
} finally {
  await sql.end();
}
