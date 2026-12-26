#!/usr/bin/env bash
set -euo pipefail

script=$PWD/scripts/ci-scope.sh
mkdir -p .tmp-review
repo=$(mktemp -d "$PWD/.tmp-review/scope-XXXXXXXX")
trap 'cd .. && rm -rf -- "$repo"' EXIT
cd "$repo"
git init -q
git config core.autocrlf false
git config core.hooksPath .git/no-hooks
git config user.name "CI fixture"
git config user.email "ci@example.invalid"
git config commit.gpgSign false
echo fixture > runtime.ts
git add runtime.ts
git commit -qm base
export BASE_SHA HEAD_SHA GITHUB_EVENT_NAME=pull_request GITHUB_OUTPUT=results
BASE_SHA=$(git rev-parse HEAD)

# Build a test merge without switching branches or executing commit hooks.
merge() {
  git read-tree "$BASE_SHA"
  for path in "$@"; do
    if [[ $path == -runtime.ts ]]; then
      git update-index --force-remove runtime.ts
    else
      git update-index --add --cacheinfo "100644,$blob,$path"
    fi
  done
  tree=$(git write-tree)
  HEAD_SHA=$(git commit-tree "$tree" -p "$BASE_SHA" -m change)
  git update-ref HEAD "$(git commit-tree "$tree" -p "$BASE_SHA" -p "$HEAD_SHA" -m merge)"
}

check() {
  local scope=$1 job expected
  shift
  for job in verify integration e2e; do
    expected=false
    if [[ " $* " == *" $job "* ]]; then expected=true; fi
    : > results
    GITHUB_JOB=$job bash "$script"
    grep -Fxq "scope=$scope" results
    grep -Fxq "active=$expected" results
  done
}

blob=$(git rev-parse HEAD:runtime.ts)
merge 'docs/a [new] file.md'
check docs verify
GITHUB_EVENT_NAME=workflow_dispatch check full verify integration e2e
HEAD_SHA=$BASE_SHA check full verify integration e2e
merge CHANGELOG.md
check docs verify
merge CHANGELOG.md apps/api/src/server.ts
check full verify integration e2e
merge docs/planning/04-configuration.md
check docs-env verify
merge .vscode/settings.json
check editor verify
merge .vscode/extensions.json
check editor verify
merge .vscode/settings.json docs/guide.md
check docs-editor verify
merge .vscode/extensions.json docs/guide.md docs/planning/04-configuration.md docs/planning/07-ui-ux.md
check docs-env-editor verify
for path in cspell.config.jsonc .markdownlint-cli2.jsonc biome.json; do
  merge "$path"
  check quality verify
done
# A dictionary change must check all supported files even alongside the environment guide.
merge cspell.config.jsonc docs/README.md docs/planning/04-configuration.md \
  docs/planning/07-ui-ux.md docs/planning/09-testing.md docs/planning/12-implementation-plan.md
check quality verify
merge .markdownlint-cli2.jsonc .vscode/settings.json biome.json docs/guide.md
check quality verify
merge .githooks/pre-commit cspell.config.jsonc docs/guide.md
check hooks verify
merge biome.json scripts/check-staged.mts
check hooks verify
merge scripts/check-conventions.mts
check hooks verify
merge apps/web/src/messages/en.json
check web verify e2e
merge .github/renovate.jsonc
check renovate
merge .githooks/pre-push
check hooks verify
merge apps/web/src/components/example.tsx
check web verify e2e
merge apps/api/tests/integration/example.ts
check api-tests verify integration
merge apps/api/src/server.ts
check app verify integration e2e
merge -runtime.ts docs/renamed.md
check full verify integration e2e
merge apps/web/src/app/page.tsx docs/guide.md
check full verify integration e2e
merge apps/api/src/server.ts cspell.config.jsonc
check full verify integration e2e
merge -runtime.ts .vscode/settings.json
check full verify integration e2e
for path in pnpm-lock.yaml package.json tsconfig.json .vscode/tasks.json unknown.json .github/workflows/ci.yml; do
  merge "$path"
  check full verify integration e2e
done
