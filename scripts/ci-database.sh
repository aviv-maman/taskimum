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
inbox=
cleanup() {
  if [[ -n ${web_pid:-} ]]; then kill "$web_pid" || true; fi
  if [[ -n ${api_pid:-} ]]; then kill "$api_pid" || true; fi
  docker rm -f "$container" >/dev/null
  if [[ -n $inbox ]]; then
    rm -f -- "$inbox/archive" "$inbox/mailpit"
    rmdir -- "$inbox"
  fi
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
REVOKE ALL ON DATABASE postgres, template1, taskimum_test FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE taskimum_test TO taskimum_test_migrator;
GRANT CONNECT ON DATABASE taskimum_test TO taskimum_test_app;
\\connect taskimum_test
GRANT CREATE, USAGE ON SCHEMA public TO taskimum_test_migrator;
GRANT USAGE ON SCHEMA public TO taskimum_test_app;
CREATE TABLE migration_probe (id integer PRIMARY KEY);
INSERT INTO migration_probe VALUES (1);
GRANT SELECT ON migration_probe TO taskimum_test_migrator;
SQL

database_command() {
  NODE_ENV=test MIGRATION_DATABASE_URL="postgresql://taskimum_test_migrator:$migrator@$target" \
    "$@"
}
database_command pnpm db:permissions:test prepare
database_command pnpm db:migrate:test
database_command pnpm db:permissions:test apply
if [[ $mode == integration ]]; then
  (cd apps/api && database_command node tests/integration/check-provision.ts)
  [[ $(sql -At -d taskimum_test -c "SELECT 'open'::registration_mode") == open ]]
fi

app_url=http://test.taskimum.localhost:3100
OTP_HMAC_SECRET=$(openssl rand -base64 32)
OTP_RATE_LIMIT_SECRET=$(openssl rand -base64 32)
echo "::add-mask::$OTP_HMAC_SECRET"
echo "::add-mask::$OTP_RATE_LIMIT_SECRET"
export OTP_HMAC_SECRET OTP_RATE_LIMIT_SECRET
database_command pnpm auth:init:test
database_url="postgresql://taskimum_test_app:$app@$target"
if [[ $mode == integration || $mode == e2e ]]; then
  inbox=$(mktemp -d)
  case $(uname -m) in
    x86_64) arch=amd64; checksum=f4c0d62fcb32faa9747037990dc7667a255224055c9ed482511448fd85e94e20 ;;
    aarch64) arch=arm64; checksum=50d1fbf5d9bb63c0eb283ec6061ae3bbe22ad37ec18115687303355514730874 ;;
    *) exit 1 ;;
  esac
  curl --fail --silent --show-error --location --proto '=https' \
    "https://github.com/axllent/mailpit/releases/download/v1.35.1/mailpit-linux-$arch.tar.gz" -o "$inbox/archive"
  printf '%s  %s\n' "$checksum" "$inbox/archive" | sha256sum --check
  tar -xzf "$inbox/archive" -C "$inbox" mailpit
  export MAILPIT_BIN="$inbox/mailpit"
fi
case $mode in
  integration)
    APP_URL=$app_url DATABASE_URL=$database_url NODE_ENV=test node apps/api/tests/integration/check-cancellation.ts
    APP_URL=$app_url DATABASE_URL=$database_url NODE_ENV=test pnpm test:api
    # Run last. Synthetic migrations live only until the disposable container exits.
    database_command node apps/api/tests/integration/check-migrations.ts
    ;;
  e2e)
    pnpm --filter @taskimum/api exec tsc --incremental false
    INITIAL_OWNER_EMAIL=owner@example.test INITIAL_REGISTRATION_MODE=open \
      DATABASE_URL=$database_url pnpm test:e2e --project=chromium
    ;;
  startup)
    APP_URL=$app_url DATABASE_URL=$database_url NODE_ENV=test node apps/api/tests/integration/check-owner.ts
    INITIAL_OWNER_EMAIL=owner@example.test INITIAL_REGISTRATION_MODE=disabled \
      APP_URL=$app_url DATABASE_URL=$database_url NODE_ENV=test PORT=8100 node apps/api/src/server.ts &
    api_pid=$!
    curl -fsS --retry 15 --retry-connrefused --retry-delay 1 http://127.0.0.1:8100/health/ready
    (
      cd apps/web
      unset OTP_HMAC_SECRET OTP_RATE_LIMIT_SECRET
      APP_URL=https://test.taskimum.localhost API_BASE_URL=http://127.0.0.1:8100 NODE_ENV=production \
        exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100
    ) &
    web_pid=$!
    curl -fsS --retry 15 --retry-connrefused --retry-delay 1 -o /dev/null http://127.0.0.1:3100/
    ;;
  *) exit 1 ;;
esac
