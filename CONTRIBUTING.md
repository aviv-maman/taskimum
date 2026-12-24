# Contributing to Taskimum

Use [issues](https://github.com/aviv-maman/taskimum/issues) for bug reports and feature requests.
Taskimum does not currently accept external code contributions. Report vulnerabilities
[privately](SECURITY.md). Omit credentials, personal information and private project data from
reports, logs and screenshots.

## Local setup

Use the Node.js version in `.node-version` and the pnpm version in `package.json`. Run
`pnpm install --frozen-lockfile` and `pnpm peers check`. Follow the
[development guide](docs/README.md#current-topic) for PostgreSQL, environment files and browsers.
Project skills are optional.

### Missing installed versions in VS Code on Windows

If hovering over a dependency in the root `package.json` shows **Latest version** but omits
**Installed version**, check the installed packages from the repository root.

```powershell
pnpm --filter taskimum list --depth 0
```

If pnpm lists the expected version, you can ignore the missing tooltip line. No reinstall is needed.
[VS Code lowercases Windows drive letters](https://github.com/microsoft/vscode/blob/main/src/vs/base/common/uri.ts)
and
[uses npm for this lookup](https://github.com/microsoft/vscode/blob/main/extensions/npm/src/features/packageJSONContribution.ts).
With npm 11.21.3, the same lookup can miss packages such as Biome on `d:\` while finding them on
`D:\`.

## Git hooks

Run `pnpm hooks:install` once per clone to enable the hooks. Installation stops if a custom path
exists. Inspect it with `git config --show-origin --get core.hooksPath`. If you choose to replace
it, run `git config --local core.hooksPath .githooks` explicitly. To remove the local setting, run
`git config --local --unset core.hooksPath`.

Commit on a short-lived branch. The hooks check staged content, local environment file structure and
the commit subject. They leave unstaged changes alone. Checkout and merge reminders require manual
action. Run `pnpm check:hooks` to exercise hooks in a disposable repository.

Switch to the branch you want to push first. The hook blocks direct pushes to `main`. It checks
configuration, types and unit tests in a temporary copy of the commit you are sending. You can leave
other edits open. Commit any fixes you want included. If the offline install reports a missing
package, run `pnpm install --frozen-lockfile` in the repository and try again.

## Maintainer workflow

1. Create a branch with `git switch -c feature/my-change`. Follow the
   [coding conventions](docs/planning/05-coding-conventions.md). Use a
   [commit subject](docs/planning/10-development-workflow.md#commit-messages) such as
   `feat(tasks): Add recurring tasks` for commits and PR titles.
2. Run `pnpm check`, `pnpm test` and `pnpm build`. Run `pnpm audit` for dependency changes. Review
   computed imports and private re-exports manually. Check applicable
   [changelog requirements](docs/planning/10-development-workflow.md#version-control).
3. Open a PR targeting `main`. Review changes and check results before squash merging. Follow
   [merged branch cleanup](docs/planning/10-development-workflow.md#merged-branch-cleanup).
4. Before release or deployment, run the applicable
   [compatibility checks](docs/planning/10-development-workflow.md#compatibility-workflow).
