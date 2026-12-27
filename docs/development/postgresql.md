# Local PostgreSQL

Follow the [manual Windows setup](../planning/10-development-workflow.md#local-environment). Use the
PostgreSQL server and command-line tools. pgAdmin is optional. Taskimum needs no Stack Builder
packages. Keep the administrator password in a password manager.

## First setup

For development, create one database, `taskimum`, and two Taskimum logins. For API and browser
tests, go directly to [disposable test setup](#disposable-test-setup).

**Fresh installations only.** Stop if any Taskimum database or role already exists. Never replace an
existing installation's connection rules with the shorter example below. Older installations may
still need restrictions on `taskimum_test_app` and `taskimum_test_migrator`.

In SQL Shell (psql), connect as the administrator to `postgres` on `127.0.0.1`, port `5432`. Check
the connection with `\conninfo`. Use
[psql password prompts](https://www.postgresql.org/docs/19/app-psql.html) for distinct passwords.
Keep passwords out of SQL text, shell history and source control.

```sql
\set ON_ERROR_STOP on
CREATE ROLE taskimum_app LOGIN;
CREATE ROLE taskimum_migrator LOGIN;
\password taskimum_app
\password taskimum_migrator

CREATE DATABASE taskimum;
REVOKE ALL ON DATABASE taskimum FROM PUBLIC;
GRANT CONNECT ON DATABASE taskimum TO taskimum_app, taskimum_migrator;
GRANT CREATE ON DATABASE taskimum TO taskimum_migrator;
\connect taskimum
GRANT CREATE, USAGE ON SCHEMA public TO taskimum_migrator;
GRANT USAGE ON SCHEMA public TO taskimum_app;
```

Use the [permission commands](#local-files-and-commands) for application tables. Never run the API
as the administrator or migrator.

## Restrict local connections

Use this block **only on the fresh development instance**. PostgreSQL grants
[connection privileges](https://www.postgresql.org/docs/19/ddl-priv.html) to `PUBLIC` by default,
including on other databases. As the administrator, run `SHOW hba_file;` and back up that file.
Place the following block before the first active rule in `pg_hba.conf`. PostgreSQL uses the
[first matching rule](https://www.postgresql.org/docs/19/auth-pg-hba-conf.html). Keep the existing
rules below it for the administrator and other projects.

```text
# Taskimum development
local taskimum taskimum_app,taskimum_migrator scram-sha-256
local all,replication taskimum_app,taskimum_migrator reject
host taskimum taskimum_app,taskimum_migrator 127.0.0.1/32 scram-sha-256
host taskimum taskimum_app,taskimum_migrator ::1/128 scram-sha-256
host all,replication taskimum_app,taskimum_migrator all reject
```

Windows applies changes to new connections immediately. Reconnect each role on `127.0.0.1` and
`::1`. Verify that `taskimum` accepts both roles and `postgres` and `template1` reject them. Verify
the administrator can still connect to `postgres`. Restore the backup if any check fails. In
pgAdmin, use the assigned database as the maintenance database for a restricted login.

## Local files and commands

In `apps/api`, copy the development
[templates](../planning/04-configuration.md#environment-template-consistency) to `.env` and
`.env.migration` if missing. Preserve existing settings. Replace the placeholder or fill the blank
URL using the corresponding role. Percent-encode special characters in the password. Processes
running as the same Windows user can read each other's files. Separate files prevent accidental
loading but do not provide OS-level access isolation.

Start PostgreSQL manually and run `pnpm env:check`. Stop application traffic during schema changes.
For an existing database with registration identifiers and no `registration_expires_at` column,
follow the
[registration deadline migration](../planning/10-development-workflow.md#registration-deadline-migration)
before starting the upgraded API.

From the repository root, follow one row from left to right.

| Target                 | Prepare default grants        | Apply schema      | Verify and grant access     |
| ---------------------- | ----------------------------- | ----------------- | --------------------------- |
| Disposable development | `pnpm db:permissions prepare` | `pnpm db:push`    | `pnpm db:permissions apply` |
| Migration target       | `pnpm db:permissions prepare` | `pnpm db:migrate` | `pnpm db:permissions apply` |

Review the destination and SQL before accepting an interactive
[push](../planning/04-configuration.md#development-database-push). For
[migrations](../planning/10-development-workflow.md#migration-execution), generate a temporary batch
with `pnpm db:generate --name=m1-database` and inspect it first. Start with an empty database. Never
replay the same changes over a pushed schema. Keep development migrations out of Git. On a new
installation,
[initialize authentication keys](../planning/04-configuration.md#authentication-configuration) after
applying the grants.

Repeat [provisioning](../planning/04-configuration.md#permission-provisioning) around rollback and
restore. If verification fails, check ownership, inherited access and database grants with the
administrator before retrying. Run `pnpm dev:api` only after provisioning. Startup checks identity,
schema and effective permissions without changing grants. Stop the API before stopping PostgreSQL.

## Disposable test setup

Use this procedure once per [API or browser run](../planning/09-testing.md#local-test-runs). Stop at
the first error and follow [cleanup](#clean-up-the-run) even if setup fails. Never reset an existing
database or add a migration probe to make it pass a check.

### Prepare a private directory

Open a clean PowerShell session at the repository root with PostgreSQL 19 tools on `PATH` and no
inherited database credentials or CI flags. Use a private `.tmp-review/` directory. Verify that port
`55439` is free or choose another unused loopback port and use it throughout. Run commands one at a
time and check each result.

```powershell
$run = Join-Path (Get-Location) ('.tmp-review\pg-' + [guid]::NewGuid())
$data = Join-Path $run 'data'
$port = 55439
New-Item -ItemType Directory -Path $run -ErrorAction Stop
git clone --no-local . "$run\src"
initdb -D "$data" -U postgres -W --auth=scram-sha-256 --encoding=UTF8 --locale=C
```

Use a new synthetic administrator password at the
[initdb prompt](https://www.postgresql.org/docs/19/app-initdb.html). Verify that the checkout
contains the revision under test. A clone omits uncommitted changes. Copy only intended changes when
testing local edits. Never copy development credentials or existing migrations into it.

### Restrict and start the test instance

Before startup, put these rules above the first active rule in **this run's** `$data\pg_hba.conf`.
Leave the administrator rules below them.

```text
local all,replication taskimum_test_app,taskimum_test_migrator reject
host taskimum_test taskimum_test_app,taskimum_test_migrator 127.0.0.1/32 scram-sha-256
host all,replication taskimum_test_app,taskimum_test_migrator all reject
```

Start only this cluster with [pg_ctl](https://www.postgresql.org/docs/19/app-pg-ctl.html). The
[server options](https://www.postgresql.org/docs/19/app-postgres.html) bind it to IPv4 loopback.
Leave the Windows service alone.

```powershell
pg_ctl -D "$data" -l "$run\postgres.log" -o "-h 127.0.0.1 -p $port" -w start
if (-not $?) { throw 'Check the test cluster before continuing' }
psql -X -h 127.0.0.1 -p $port -U postgres -d postgres
```

In psql, run `\conninfo`, `SHOW data_directory;` and `SHOW server_version;`. Continue only if the
host, port, administrator, directory and major version match this run.

### Create the test roles and database

Enter these commands one at a time. Use two new, distinct synthetic passwords at the prompts. After
`\connect`, confirm the database is `taskimum_test` on the same host and port before granting
access. The administrator owns the [CI migration probe](../../scripts/ci-database.sh). Only the
migrator needs to read it.

```sql
\set ON_ERROR_STOP on
CREATE ROLE taskimum_test_app LOGIN;
CREATE ROLE taskimum_test_migrator LOGIN;
\password taskimum_test_app
\password taskimum_test_migrator
CREATE DATABASE taskimum_test;
REVOKE ALL ON DATABASE postgres, template1, taskimum_test FROM PUBLIC;
GRANT CONNECT ON DATABASE taskimum_test TO taskimum_test_app;
GRANT CONNECT, CREATE ON DATABASE taskimum_test TO taskimum_test_migrator;
\connect taskimum_test
\conninfo
GRANT USAGE ON SCHEMA public TO taskimum_test_app;
GRANT CREATE, USAGE ON SCHEMA public TO taskimum_test_migrator;
CREATE TABLE public.migration_probe (id integer PRIMARY KEY);
INSERT INTO public.migration_probe VALUES (1);
GRANT SELECT ON public.migration_probe TO taskimum_test_migrator;
\quit
```

Reconnect with `psql -X -h 127.0.0.1 -p $port -U ROLE -d DATABASE`, substituting each test role and
database name. Both must connect to `taskimum_test` and be denied access to `postgres` and
`template1`. Check `SELECT current_user, current_database();` on successful connections and quit.

### Configure and run one suite

Run `Set-Location -LiteralPath "$run\src"` and `pnpm install --frozen-lockfile`. Provide the
[verified Mailpit executable](../planning/10-development-workflow.md#local-environment) via
`MAILPIT_BIN` and leave ports `1026` and `8026` free. For browser tests, install the
[browser binaries](../README.md#verify-changes) and leave ports `3100` and `8100` free.

In this checkout's `apps/api`, copy `.env.test.example` and `.env.test.migration.example` without
the `.example` suffix. In **both** database URLs replace port `5432` with the chosen port. Verify
the host is `127.0.0.1`, the database is `taskimum_test` and each URL uses its
[assigned role](../planning/04-configuration.md#test-database-configuration) and percent-encoded
password.

- In `.env.test`, set `DATABASE_URL` and generate independent
  [authentication keys](../planning/04-configuration.md#authentication-configuration) for this run.
  Keep `INITIAL_OWNER_EMAIL=owner@example.test` and `INITIAL_REGISTRATION_MODE=open`.
- In `.env.test.migration`, set `MIGRATION_DATABASE_URL`. Keep migration credentials out of the
  runtime file.

From `$run\src`, run `pnpm env:check` and `pnpm db:generate --name=test-schema`. Inspect the SQL in
`apps/api/src/db/migrations/` before applying it. Initialize the keys once, after permissions pass.

```powershell
pnpm db:permissions:test prepare
pnpm db:migrate:test
pnpm db:permissions:test apply
pnpm auth:init:test
```

Run **one** of `pnpm test:api` or `pnpm test:e2e`. Check for failures and skipped tests.

### Clean up the run

Close psql and stop any remaining test processes started by this run, including Mailpit and the
browser servers. If the cluster started, verify its directory with `pg_ctl -D "$data" status`, then
run `pg_ctl -D "$data" -m fast -w stop`. Confirm shutdown and that the test ports are free. If
ownership or shutdown is uncertain, stop and investigate before deleting anything.

Return to the original repository. Verify the resolved `$run` path is the unique directory created
for this run under `.tmp-review/`. Remove only that directory, including its checkout, synthetic
credentials, logs and database. Close the test shell. Start again with a new directory and new
credentials for the next suite.
