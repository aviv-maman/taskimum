#!/usr/bin/env bash
set -euo pipefail

check() {
  echo "::group::$*"
  "$@"
  echo "::endgroup::"
}

validator=
case ${SCOPE:-full} in
  renovate) exec bash scripts/check-workflows.sh renovate ;;
  docs|docs-env)
    if [[ $SCOPE == docs ]]; then
      check pnpm --filter taskimum install --frozen-lockfile
    else
      check pnpm install --frozen-lockfile
      check pnpm env:check
    fi
    check pnpm exec markdownlint-cli2 "*.md" "docs/**/*.md" ".github/*.md"
    check pnpm exec cspell --no-progress "**/*.md"
    exit 0
    ;;
  app|api-tests|web|hooks) ;;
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
if [[ ${SCOPE:-full} != hooks ]]; then
  check pnpm peers check
  check pnpm audit
  check pnpm check:types
  check git ls-files --error-unmatch apps/web/src/astryx-themes.ts
  check pnpm --filter @taskimum/web exec astryx theme add neutral
  check git diff --exit-code -- apps/web/src/astryx-themes.ts
fi
check pnpm typecheck:ci
if [[ ${SCOPE:-full} == hooks ]]; then
  check pnpm check:hooks --committed
  exit 0
fi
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
