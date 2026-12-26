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
    docs=
    editor=false
    quality=false
    hooks=false
    while IFS= read -r -d '' path; do
      case "$path" in
        docs/planning/04-configuration.md) kind=repo; docs=docs-env ;;
        docs/*.md|README.md|CHANGELOG.md|CONTRIBUTING.md|AGENTS.md|SECURITY.md|.github/*.md) kind=repo; docs=${docs:-docs} ;;
        .vscode/settings.json|.vscode/extensions.json) kind=repo; editor=true ;;
        biome.json|cspell.config.jsonc|.markdownlint-cli2.jsonc) kind=repo; quality=true ;;
        .githooks/*|scripts/check-hooks.mts|scripts/check-staged.mts|scripts/check-conventions.mts|scripts/check-subject.mts|scripts/install-hooks.mts) kind=repo; hooks=true ;;
        .github/renovate.jsonc) kind=renovate ;;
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
    # Quality covers docs and editor checks. Hook changes also need TypeScript.
    if [[ $scope == repo ]]; then
      if [[ $hooks == true ]]; then
        scope=hooks
      elif [[ $quality == true ]]; then
        scope=quality
      elif [[ $editor == true ]]; then
        scope=${docs:+$docs-}editor
      else
        scope=$docs
      fi
    fi
  fi
fi

active=true
application=true
case "$scope" in
  editor|docs|docs-env|docs-editor|docs-env-editor|quality|hooks|renovate) application=false ;;
esac
case "$GITHUB_JOB:$scope" in
  verify:renovate) active=false ;;
  verify:*) ;;
  integration:web|e2e:api-tests) active=false ;;
  *) active=$application ;;
esac
echo "Scope $scope, set up Node for $GITHUB_JOB: $active"
printf 'scope=%s\nactive=%s\n' "$scope" "$active" >> "$GITHUB_OUTPUT"
