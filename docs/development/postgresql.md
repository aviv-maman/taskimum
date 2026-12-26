# Local PostgreSQL

Follow the [manual Windows setup](../planning/10-development-workflow.md#local-environment). Use the
PostgreSQL server and command-line tools. pgAdmin is optional. Taskimum needs no Stack Builder
packages. Keep the administrator password in a password manager.

## First setup

Use a new local instance. In SQL Shell (psql), connect as the administrator to `postgres` on
`127.0.0.1`, port `5432`. Check the connection with `\conninfo`. Stop if any Taskimum database or
role already exists. The commands below are for a fresh setup only.

Use [psql password prompts](https://www.postgresql.org/docs/current/app-psql.html) for four distinct
passwords. Keep passwords out of SQL text, shell history and source control.

```sql
\set ON_ERROR_STOP on
CREATE ROLE taskimum_app LOGIN;
CREATE ROLE taskimum_migrator LOGIN;
CREATE ROLE taskimum_test_app LOGIN;
CREATE ROLE taskimum_test_migrator LOGIN;
\password taskimum_app
\password taskimum_migrator
\password taskimum_test_app
\password taskimum_test_migrator

CREATE DATABASE taskimum;
REVOKE ALL ON DATABASE taskimum FROM PUBLIC;
GRANT CONNECT ON DATABASE taskimum TO taskimum_app, taskimum_migrator;
GRANT CREATE ON DATABASE taskimum TO taskimum_migrator;
\connect taskimum
GRANT CREATE, USAGE ON SCHEMA public TO taskimum_migrator;
GRANT USAGE ON SCHEMA public TO taskimum_app;

CREATE DATABASE taskimum_test;
REVOKE ALL ON DATABASE taskimum_test FROM PUBLIC;
GRANT CONNECT ON DATABASE taskimum_test TO taskimum_test_app, taskimum_test_migrator;
GRANT CREATE ON DATABASE taskimum_test TO taskimum_test_migrator;
\connect taskimum_test
GRANT CREATE, USAGE ON SCHEMA public TO taskimum_test_migrator;
GRANT USAGE ON SCHEMA public TO taskimum_test_app;
```

Use the [permission commands](#local-files-and-commands) for application tables. Never run the API
as the administrator or migrator.

## Restrict local connections

PostgreSQL grants [connection privileges](https://www.postgresql.org/docs/19/ddl-priv.html) to
`PUBLIC` by default, including on other databases. As the administrator, run `SHOW hba_file;` and
back up that file. Place the following block before the first active rule in `pg_hba.conf`.
PostgreSQL uses the [first matching rule](https://www.postgresql.org/docs/19/auth-pg-hba-conf.html).
Keep the existing rules below it for the administrator and other projects.

```text
# Taskimum local database isolation
local taskimum taskimum_app,taskimum_migrator scram-sha-256
local taskimum_test taskimum_test_app,taskimum_test_migrator scram-sha-256
local all,replication taskimum_app,taskimum_migrator,taskimum_test_app,taskimum_test_migrator reject
host taskimum taskimum_app,taskimum_migrator 127.0.0.1/32 scram-sha-256
host taskimum taskimum_app,taskimum_migrator ::1/128 scram-sha-256
host taskimum_test taskimum_test_app,taskimum_test_migrator 127.0.0.1/32 scram-sha-256
host taskimum_test taskimum_test_app,taskimum_test_migrator ::1/128 scram-sha-256
host all,replication taskimum_app,taskimum_migrator,taskimum_test_app,taskimum_test_migrator all reject
```

Windows applies changes to new connections immediately. Reconnect each role on `127.0.0.1` and
`::1`. Verify that only its assigned database accepts it. Check that the other Taskimum database,
`postgres` and `template1` reject it. Verify the administrator can still connect to `postgres`.
Restore the backup if any check fails. In pgAdmin, use the assigned database as the maintenance
database for a restricted login.

## Local files and commands

In `apps/api`, copy each needed
[environment template](../planning/04-configuration.md#environment-template-consistency) to its
private filename by removing `.example`. Preserve existing settings. Replace the placeholder or fill
the blank URL using the corresponding role. Percent-encode special characters in the password.
Processes running as the same Windows user can read each other's files. Separate files prevent
accidental loading but do not provide OS-level access isolation.

Start PostgreSQL manually and run `pnpm env:check`. Stop application traffic during schema changes.
For an existing database with registration identifiers and no `registration_expires_at` column,
follow the
[registration deadline migration](../planning/10-development-workflow.md#registration-deadline-migration)
before starting the upgraded API.

From the repository root, follow one row from left to right.

| Target                 | Prepare default grants             | Apply schema           | Verify and grant access          |
| ---------------------- | ---------------------------------- | ---------------------- | -------------------------------- |
| Disposable development | `pnpm db:permissions prepare`      | `pnpm db:push`         | `pnpm db:permissions apply`      |
| Migration target       | `pnpm db:permissions prepare`      | `pnpm db:migrate`      | `pnpm db:permissions apply`      |
| Isolated test          | `pnpm db:permissions:test prepare` | `pnpm db:migrate:test` | `pnpm db:permissions:test apply` |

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
