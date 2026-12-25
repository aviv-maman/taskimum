import { getTableColumns, getTableName, type Table } from "drizzle-orm";
import type { ISql, Sql, TransactionSql } from "postgres";
import { applicationSettings } from "./schema/application-settings.ts";
import { recoveryCodes, sessions, users, verifications } from "./schema/auth.ts";
import { authenticationKeyState } from "./schema/authentication-key-state.ts";
import { otpLimits } from "./schema/otp-limits.ts";
import { securityEvents } from "./schema/security-events.ts";
import { workspaces } from "./schema/workspaces.ts";
import { verifySchema } from "./schema-invariants.ts";

// PostgreSQL catalog identifiers.
// cspell:words aclexplode attacl attisdropped attname attnotnull attnum attrelid defaclacl
// cspell:words atthasdef atttypid atttypmod
// cspell:words defaclnamespace defaclobjtype defaclrole nspname regnamespace regrole relacl
// cspell:words relkind relname relnamespace relowner rolbypassrls rolcanlogin rolcreatedb
// cspell:words rolcreaterole rolname rolreplication rolsuper

type Access = {
  table: Table;
  insert: boolean | string[];
  update: string[];
  delete: boolean;
};

const policy: Access[] = [
  {
    delete: false,
    insert: true,
    table: users,
    update: [
      "name",
      "email",
      "email_verified",
      "updated_at",
      "onboarding_completed_at",
      "last_login_at",
      "auth_version",
    ],
  },
  { delete: true, insert: true, table: sessions, update: ["expires_at", "updated_at"] },
  { delete: true, insert: true, table: verifications, update: ["failed_attempts", "updated_at"] },
  {
    delete: true,
    insert: true,
    table: otpLimits,
    update: ["request_times", "failure_times", "registration_verification_id"],
  },
  // PostgreSQL requires one updatable column to lock recovery rows. Never update slots.
  { delete: true, insert: true, table: recoveryCodes, update: ["slot"] },
  { delete: false, insert: false, table: authenticationKeyState, update: [] },
  {
    delete: false,
    insert: ["owner_user_id", "registration_mode"],
    table: applicationSettings,
    update: ["registration_mode", "updated_at"],
  },
  { delete: true, insert: true, table: securityEvents, update: [] },
  { delete: false, insert: true, table: workspaces, update: ["name", "time_zone", "updated_at"] },
];

function requireAccess(condition: unknown) {
  if (!condition) throw new Error("Database provisioning check failed");
}

// Both connection names come from the validated database target, never from CLI role arguments.
export async function verifyDefaults(sql: ISql, database: string) {
  const runtime = `${database}_app`;
  const owner = `${database}_migrator`;
  const [result] = await sql`select current_database() = ${database} and not pg_is_in_recovery()
    and not exists (
      select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
      where d.defaclrole = ${owner}::regrole and d.defaclobjtype = 'r'
        and d.defaclnamespace in (0, 'public'::regnamespace)
        and (a.grantee = 0 or a.grantee = ${runtime}::regrole
          or pg_has_role(${runtime}::name, a.grantee, 'USAGE'))
    ) as ok`;
  requireAccess(result?.ok);
}

export async function verifyPermissions(sql: TransactionSql, database: string) {
  await verifyDefaults(sql, database);
  // Match PostgreSQL 19's catalog rendering without changing the pooled session's defaults.
  await sql`select set_config('IntervalStyle', 'postgres', true),
    set_config('quote_all_identifiers', 'off', true)`;
  const runtime = `${database}_app`;
  const owner = `${database}_migrator`;
  const [role] = await sql`select r.rolcanlogin and not (r.rolsuper or r.rolcreaterole
    or r.rolcreatedb or r.rolreplication or r.rolbypassrls)
    and has_database_privilege(r.oid,current_database(),'CONNECT')
    and not has_database_privilege(r.oid,current_database(),'CREATE,TEMPORARY,CONNECT WITH GRANT OPTION')
    and has_schema_privilege(r.oid,'public','USAGE')
    and not has_schema_privilege(r.oid,'public','CREATE,USAGE WITH GRANT OPTION')
    and not exists (select 1 from pg_roles p where p.oid <> r.oid and pg_has_role(r.oid,p.oid,'SET'))
    and not exists (select 1 from pg_namespace n where n.nspname='drizzle'
      and has_schema_privilege(r.oid,n.oid,'USAGE,CREATE'))
    and not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='drizzle' and c.relkind='r' and
      (has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
       or has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')))
    as ok from pg_roles r where r.rolname=${runtime}`;
  requireAccess(role?.ok);
  const rows = await sql`select c.relname, a.attname, a.attnotnull, a.atthasdef,
    format_type(a.atttypid,a.atttypmod) as data_type,
    c.relowner = ${owner}::regrole and c.relkind='r'
    and has_table_privilege(r.oid,c.oid,'SELECT')
    and not has_table_privilege(r.oid,c.oid,
      'UPDATE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN,SELECT WITH GRANT OPTION,DELETE WITH GRANT OPTION')
    and not has_column_privilege(r.oid,c.oid,a.attnum,
      'REFERENCES,SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION')
    and not exists (select 1 from aclexplode(c.relacl) where grantee=0)
    and not exists (select 1 from aclexplode(a.attacl) where grantee=0) as ok,
    has_column_privilege(r.oid,c.oid,a.attnum,'INSERT') as ins,
    has_column_privilege(r.oid,c.oid,a.attnum,'UPDATE') as upd,
    has_table_privilege(r.oid,c.oid,'DELETE') as del
    from pg_class c join pg_attribute a on a.attrelid=c.oid
    cross join pg_roles r
    where c.relnamespace='public'::regnamespace and a.attnum>0 and not a.attisdropped
    and r.rolname=${runtime} and c.relname in ${sql(policy.map((p) => getTableName(p.table)))}`;
  for (const access of policy) {
    const columns = Object.values(getTableColumns(access.table));
    const actual = rows.filter((r) => r.relname === getTableName(access.table));
    requireAccess(actual.length === columns.length);
    for (const column of columns) {
      const row = actual.find((r) => r.attname === column.name);
      const insert =
        typeof access.insert === "boolean" ? access.insert : access.insert.includes(column.name);
      requireAccess(
        row?.ok &&
          row.attnotnull === column.notNull &&
          row.atthasdef === column.hasDefault &&
          row.data_type === column.getSQLType() &&
          row.ins === insert &&
          row.upd === access.update.includes(column.name) &&
          row.del === access.delete,
      );
    }
  }
  await verifySchema(sql);
}

export async function provision(client: Sql, database: string, phase: "prepare" | "apply") {
  const runtime = `${database}_app`;
  const owner = `${database}_migrator`;
  await client.begin(async (sql) => {
    const [identity] = await sql`select current_user=${owner} and current_database()=${database}
      and not pg_is_in_recovery() and not current_setting('is_superuser')::boolean
      and exists(select 1 from pg_roles where rolname=${runtime})
      and has_schema_privilege('public','CREATE') and has_schema_privilege('public','USAGE') as ok`;
    requireAccess(identity?.ok);
    const role = sql(runtime);
    if (phase === "prepare") {
      await sql`alter default privileges revoke all on tables from public, ${role}`;
      await sql`alter default privileges in schema public revoke all on tables from public, ${role}`;
    }
    await verifyDefaults(sql, database);
    if (phase === "prepare") return;
    for (const access of policy) {
      const table = sql(`public.${getTableName(access.table)}`);
      await sql`revoke all on table ${table} from public, ${role}`;
      await sql`grant select on table ${table} to ${role}`;
      if (access.insert === true) await sql`grant insert on table ${table} to ${role}`;
      else if (access.insert)
        await sql`grant insert (${sql(access.insert)}) on table ${table} to ${role}`;
      if (access.update.length)
        await sql`grant update (${sql(access.update)}) on table ${table} to ${role}`;
      if (access.delete) await sql`grant delete on table ${table} to ${role}`;
    }
    await verifyPermissions(sql, database);
  });
}
