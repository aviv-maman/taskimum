#!/usr/bin/env bash
set -euo pipefail

# Only narrow a PR run when the checkout is exactly GitHub's two-parent test merge.
scope=full
if [[ $GITHUB_EVENT_NAME == pull_request && -n ${BASE_SHA:-} && -n ${HEAD_SHA:-} ]] &&
  [[ $(git show -s --format=%P HEAD) == "$BASE_SHA $HEAD_SHA" ]]; then
  paths=$(mktemp)
  trap 'rm -f -- "$paths"' EXIT
  if git diff --no-renames --name-only -z HEAD^1 HEAD -- > "$paths"; then
    group=
    config=false
    while IFS= read -r -d '' path; do
      case "$path" in
        docs/planning/04-configuration.md) kind=docs; config=true ;;
        docs/*.md|README.md|CONTRIBUTING.md|AGENTS.md|SECURITY.md|.github/*.md) kind=docs ;;
        .github/renovate.jsonc) kind=renovate ;;
        .githooks/*|scripts/check-hooks.mts|scripts/check-staged.mts|scripts/check-subject.mts|scripts/install-hooks.mts) kind=hooks ;;
        apps/web/src/app/*.tsx|apps/web/src/app/*.css|apps/web/src/components/*|apps/web/src/styles/*|apps/web/src/messages/*) kind=web ;;
        apps/api/tests/*.ts) kind=api-tests ;;
        apps/*/src/*/config/*|apps/*/src/config/*) kind=full ;;
        apps/web/src/*|apps/api/src/*|apps/api/openapi.json|apps/web/tests/*) kind=app ;;
        *) kind=full ;;
      esac
      if [[ -n $group && $group != "$kind" ]]; then
        group=full
        break
      fi
      group=$kind
    done < "$paths"
    scope=${group:-full}
    if [[ $scope == docs && $config == true ]]; then scope=docs-env; fi
  fi
fi

active=true
application=true
case "$scope" in
  docs|docs-env|hooks|renovate) application=false ;;
esac
case "$GITHUB_JOB:$scope" in
  verify:renovate) active=false ;;
  verify:*) ;;
  integration:web|e2e:api-tests) active=false ;;
  *) active=$application ;;
esac
echo "Scope $scope, set up Node for $GITHUB_JOB: $active"
printf 'scope=%s\nactive=%s\napplication=%s\n' "$scope" "$active" "$application" >> "$GITHUB_OUTPUT"
