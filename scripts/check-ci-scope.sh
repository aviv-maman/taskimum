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
  local scope=$1 job expected application=false
  shift
  if [[ " $* " == *" application "* ]]; then application=true; fi
  for job in verify integration e2e; do
    expected=false
    if [[ " $* " == *" $job "* ]]; then expected=true; fi
    : > results
    GITHUB_JOB=$job bash "$script"
    grep -Fxq "scope=$scope" results
    grep -Fxq "application=$application" results
    grep -Fxq "active=$expected" results
  done
}

blob=$(git rev-parse HEAD:runtime.ts)
merge 'docs/a [new] file.md'
check docs verify
GITHUB_EVENT_NAME=push check full application verify integration e2e
HEAD_SHA=$BASE_SHA check full application verify integration e2e
merge docs/planning/04-configuration.md
check docs-env verify
merge .github/renovate.jsonc
check renovate
merge .githooks/pre-push
check hooks verify
merge apps/web/src/components/example.tsx
check web application verify e2e
merge apps/api/tests/integration/example.ts
check api-tests application verify integration
merge apps/api/src/server.ts
check app application verify integration e2e
merge -runtime.ts docs/renamed.md
check full application verify integration e2e
merge apps/web/src/app/page.tsx docs/guide.md
check full application verify integration e2e
merge pnpm-lock.yaml
check full application verify integration e2e
