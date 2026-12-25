#!/usr/bin/env bash
set -euo pipefail
# Linux hosted runners only. Never accept an existing database or migration directory.
[[ ${GITHUB_ACTIONS:-} == true && ${CI:-} == true && ! -e apps/api/src/db/migrations ]]
[[ -z ${DATABASE_URL+x} && -z ${MIGRATION_DATABASE_URL+x} ]]
mode=${1:?Expected integration, e2e or startup}
image=postgres:19@sha256:a3b48114862b375a73475637947e96ac529f8833eb805f85e9b3c7257e5f03e8
# The manual startup check already installed dependencies and built the applications.
if [[ $mode != startup ]]; then
  docker pull "$image" &
  pull=$!
  pnpm install --frozen-lockfile
  if [[ $mode == e2e ]]; then
    pnpm exec playwright install --only-shell chromium
    # Check runner font coverage for English UI and Hebrew display names.
    for lang in en he; do
      if [[ -z $(fc-list ":lang=$lang") ]]; then
        echo "Missing fonts for $lang on the Chromium runner." >&2
        exit 1
      fi
    done
  else
    pnpm --filter @taskimum/api check:timeout
  fi
  wait "$pull"
fi
pnpm db:generate --name=ci-schema

admin=$(openssl rand -hex 32)
app=$(openssl rand -hex 32)
migrator=$(openssl rand -hex 32)
for password in "$admin" "$app" "$migrator"; do
  echo "::add-mask::$password"
done

container=$(POSTGRES_PASSWORD="$admin" docker run --detach --rm --env POSTGRES_PASSWORD \
  --publish 127.0.0.1::5432 \
  "$image")
cleanup() {
  if [[ -n ${web_pid:-} ]]; then kill "$web_pid" || true; fi
  if [[ -n ${api_pid:-} ]]; then kill "$api_pid" || true; fi
  docker rm -f "$container" >/dev/null
}
trap cleanup EXIT
port=$(docker port "$container" 5432/tcp)
target="127.0.0.1:${port##*:}/taskimum_test"
for attempt in {1..60}; do
  if docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 1
done
sql() {
  docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres "$@"
}
sql <<SQL
CREATE ROLE taskimum_test_migrator LOGIN PASSWORD '$migrator';
CREATE ROLE taskimum_test_app LOGIN PASSWORD '$app';
CREATE DATABASE taskimum_test;
REVOKE CONNECT ON DATABASE postgres, template1, taskimum_test FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE taskimum_test TO taskimum_test_migrator;
GRANT CONNECT ON DATABASE taskimum_test TO taskimum_test_app;
\\connect taskimum_test
GRANT CREATE, USAGE ON SCHEMA public TO taskimum_test_migrator;
GRANT USAGE ON SCHEMA public TO taskimum_test_app;
ALTER DEFAULT PRIVILEGES FOR ROLE taskimum_test_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO taskimum_test_app;
CREATE TABLE migration_probe (id integer PRIMARY KEY);
INSERT INTO migration_probe VALUES (1);
SQL

migrate() {
  NODE_ENV=test MIGRATION_DATABASE_URL="postgresql://taskimum_test_migrator:$migrator@$target" \
    pnpm db:migrate:test
}
migrate
if [[ $mode == integration ]]; then
  # This is the only reversible migration in the current disposable foundation schema.
  sql -d taskimum_test <<'SQL'
BEGIN;
DROP TYPE public.registration_mode;
DELETE FROM drizzle.__drizzle_migrations;
COMMIT;
SQL
  migrate
  migrate
  [[ $(sql -At -d taskimum_test -c "SELECT count(*) FROM drizzle.__drizzle_migrations") == 1 ]]
  [[ $(sql -At -d taskimum_test -c "SELECT id FROM migration_probe") == 1 ]]
  [[ $(sql -At -d taskimum_test -c "SELECT 'open'::registration_mode") == open ]]
fi

app_url=http://test.taskimum.localhost:3100
database_url="postgresql://taskimum_test_app:$app@$target"
case $mode in
  integration)
    APP_URL=$app_url DATABASE_URL=$database_url NODE_ENV=test pnpm test:api
    # Run last. Synthetic migrations live only until the disposable container exits.
    sql -d taskimum_test -c "GRANT SELECT ON migration_probe TO taskimum_test_migrator"
    NODE_ENV=test MIGRATION_DATABASE_URL="postgresql://taskimum_test_migrator:$migrator@$target" \
      node apps/api/tests/integration/check-migrations.ts
    ;;
  e2e)
    pnpm --filter @taskimum/api exec tsc --incremental false
    DATABASE_URL=$database_url pnpm test:e2e --project=chromium
    ;;
  startup)
    APP_URL=$app_url DATABASE_URL=$database_url NODE_ENV=test PORT=8100 node apps/api/src/server.ts &
    api_pid=$!
    curl -fsS --retry 15 --retry-connrefused --retry-delay 1 http://127.0.0.1:8100/health/ready
    (
      cd apps/web
      APP_URL=https://test.taskimum.localhost API_BASE_URL=http://127.0.0.1:8100 NODE_ENV=production \
        exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100
    ) &
    web_pid=$!
    curl -fsS --retry 15 --retry-connrefused --retry-delay 1 -o /dev/null http://127.0.0.1:3100/
    ;;
  *) exit 1 ;;
esac
