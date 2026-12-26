#!/usr/bin/env bash
set -euo pipefail

check() {
  echo "::group::$*"
  "$@"
  echo "::endgroup::"
}

validator=
scope=${SCOPE:-full}
case $scope in
  renovate) exec bash scripts/check-workflows.sh renovate ;;
  editor|docs|docs-env|docs-editor|docs-env-editor)
    if [[ $scope == docs-env* ]]; then
      check pnpm install --frozen-lockfile
      check pnpm env:check
    else
      check pnpm --filter taskimum install --frozen-lockfile
    fi
    if [[ $scope == *editor && -d .vscode ]]; then check pnpm exec biome check .vscode; fi
    if [[ $scope == docs* ]]; then
      check pnpm exec markdownlint-cli2 "*.md" "docs/**/*.md" ".github/*.md"
      check pnpm exec cspell --no-progress "**/*.md"
    fi
    exit 0
    ;;
  app|api-tests|web|quality|hooks) ;;
  *)
    # Overlap the large validator download with independent checks. Keep its logs separate.
    log=$(mktemp)
    trap 'rm -f -- "$log"' EXIT
    bash scripts/check-workflows.sh renovate > "$log" 2>&1 &
    validator=$!
    ;;
esac

check pnpm install --frozen-lockfile
check pnpm quality
if [[ $scope == hooks || $scope == quality ]]; then
  if [[ $scope == hooks ]]; then check pnpm typecheck:ci; fi
  check pnpm check:hooks --committed
  exit 0
fi
check pnpm peers check
check pnpm audit
check pnpm check:types
check git ls-files --error-unmatch apps/web/src/astryx-themes.ts
check pnpm --filter @taskimum/web exec astryx theme add neutral
check git diff --exit-code -- apps/web/src/astryx-themes.ts
check pnpm typecheck:ci
check pnpm test:unit
if [[ -n $validator ]]; then
  check bash scripts/check-ci-scope.sh
  check pnpm check:hooks --committed
  check bash scripts/check-workflows.sh workflows
  echo "::group::Validate Renovate configuration"
  status=0
  wait "$validator" || status=$?
  cat "$log"
  echo "::endgroup::"
  exit "$status"
fi
