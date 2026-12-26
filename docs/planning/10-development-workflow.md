# Development workflow and infrastructure

## Local environment

| Topic                 | Decision                          |
| --------------------- | --------------------------------- |
| Windows development   | Fully native                      |
| Pi stable hosting     | Docker Compose preferred          |
| Deployment            | Manual initially, automated later |
| Preview               | Deferred                          |
| Email library         | Nodemailer                        |
| Email protocol        | SMTP                              |
| Development email     | Mailpit native Windows executable |
| Stable email provider | Undecided                         |

Use native Windows PostgreSQL and Mailpit. No Windows Docker requirement. Keep Pi hosting separate
from daily development. Isolate each project's services, credentials, databases and backups. No
public exposure by default.

Use [Mailpit 1.35.1](https://github.com/axllent/mailpit/releases/tag/v1.35.1) with the
[local and CI settings](04-configuration.md#local-defaults). Verify the release archive's SHA-256
before extraction. Pin the version and checksum in CI. Reassess both on upgrades.

Set `MAILPIT_BIN` to the verified executable for API and browser tests. On Windows the default is
`apps/api/.tmp-review/mailpit-1.35.1/mailpit.exe`. Leave the test ports free. Each suite starts and
stops its own private instance. The TLS test uses OpenSSL from Git for Windows or the Linux runner
to generate a temporary certificate.

| Archive                      | SHA-256                                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| `mailpit-windows-amd64.zip`  | `9d2c3cff5066130b4ec441a6d4e8bc53bc291ad9eaaab640ae120f912d708d27` |
| `mailpit-linux-amd64.tar.gz` | `f4c0d62fcb32faa9747037990dc7667a255224055c9ed482511448fd85e94e20` |
| `mailpit-linux-arm64.tar.gz` | `50d1fbf5d9bb63c0eb283ec6061ae3bbe22ad37ec18115687303355514730874` |

Install [PostgreSQL 19 for Windows](https://www.postgresql.org/download/windows/) manually with the
server and command-line tools. In Windows Services (`services.msc`), set the PostgreSQL service
startup type to **Manual**. Stop it after installation if it is running. Start it explicitly before
development and stop it when finished. Taskimum commands must never start the service.

In the local cluster's `postgresql.conf`, set
[`listen_addresses = 'localhost'`](https://www.postgresql.org/docs/19/runtime-config-connection.html#GUC-LISTEN-ADDRESSES)
to accept connections only on loopback. Restart the service after changing this setting.

## Root script names

Introduce each script only at the milestone that needs it.

| Command                    | Purpose                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev:web`             | Start Next.js                                                                                                              |
| `pnpm dev:api`             | Start Fastify                                                                                                              |
| `pnpm admin:recover`       | [Recover application owner access](08-security.md#application-owner-recovery) on the server                                |
| `pnpm hooks:install`       | Enable [native Git hooks](#local-hooks-and-editor) for the current repository                                              |
| `pnpm build`               | Verify production builds                                                                                                   |
| `pnpm lint`                | Run Biome checks                                                                                                           |
| `pnpm format`              | Format files with Biome                                                                                                    |
| `pnpm typecheck`           | Check root tooling, web and API separately using their [TypeScript configs](04-configuration.md#configuration-layout)      |
| `pnpm env:check`           | Run read-only [environment checks](#environment-checks)                                                                    |
| `pnpm test:unit`           | Run only the [Playwright `unit` project](09-testing.md#playwright-projects), without a database or application servers     |
| `pnpm test:api`            | Run API integration tests on a [disposable database](09-testing.md#local-test-runs)                                        |
| `pnpm test:e2e`            | Run browser tests on a [separate fresh database](09-testing.md#local-test-runs)                                            |
| `pnpm db:migrate`          | Run database migrations with [isolated credentials](04-configuration.md#migration-credentials)                             |
| `pnpm db:migrate:test`     | Migrate only the test database with [test migration credentials](04-configuration.md#test-database-configuration)          |
| `pnpm db:permissions`      | [Prepare defaults or apply grants](04-configuration.md#permission-provisioning) with the migration role                    |
| `pnpm db:permissions:test` | Prepare defaults or apply grants only on the test database                                                                 |
| `pnpm db:seed`             | Load [development sample data](#development-sample-data) manually                                                          |
| `pnpm db:push`             | Apply [guarded schema changes](04-configuration.md#development-database-push) to the disposable local development database |
| `pnpm db:generate`         | Generate SQL and metadata for migration tests or release preparation                                                       |
| `pnpm auth:init`           | Initialize [authentication key state](04-configuration.md#authentication-configuration) on a new installation              |
| `pnpm auth:init:test`      | Initialize the separate test installation                                                                                  |
| `pnpm api:spec`            | Generate the OpenAPI specification                                                                                         |
| `pnpm api:types`           | Generate frontend API types                                                                                                |
| `pnpm check`               | Run applicable local verification checks                                                                                   |
| `pnpm check:astryx`        | Verify the web production build and [Astryx styling](11-ai-agents.md#astryx-workflow) locally                              |

After changing Fastify routes or schemas, run `pnpm api:spec` then `pnpm api:types`. Review both
[generated artifacts](03-architecture.md#file-locations) together. Neither command requires a
running server or database. `pnpm check` runs both with `--check` to detect drift without
overwriting files.

## Development sample data

Write TypeScript seeds in `apps/api/src/db/seeds/` without additional dependencies initially. Use
predictable fictional data. Repeated runs must avoid duplicates. Keep required application data
independent of optional samples.

Run seeds only on explicit request in development. Disable seeding in production and never run it at
application startup.

## Version control

The maintainer will use their existing GitHub account. Omit personal details from documentation and
minimize public Git metadata.

- In Taskimum’s local Git configuration only, set `user.name` to the GitHub username and
  `user.email` to the account’s
  [GitHub-provided `noreply` address](https://docs.github.com/en/account-and-profile/reference/email-addresses-reference).
- In
  [GitHub account email settings](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/blocking-command-line-pushes-that-expose-your-personal-email-address),
  enable **Keep my email addresses private** and **Block command line pushes that expose my email**.
- Before the first commit, verify the effective author and committer identities. Before publishing
  each release, verify the tagger name and email in the annotated tag. GitHub’s push protection
  checks only the latest commit’s author email.

Exclude TypeScript caches with `*.tsbuildinfo` in the root `.gitignore`.

Keep temporary review files and disposable database clusters under `.tmp-review/` at the repository
root or in the app being tested. Git ignores these directories. Remove each review's temporary files
when finished.

| File                                                  | Commit to Git?                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Drizzle TypeScript schema                             | Yes                                                                                   |
| Generated SQL migrations, JSON snapshots and journals | No during development. Ignore `apps/api/src/db/migrations/` in the root `.gitignore`. |
| Generated OpenAPI specification                       | Yes                                                                                   |
| Generated Hey API types                               | Yes                                                                                   |
| `pnpm-lock.yaml`                                      | Yes                                                                                   |
| Production build output                               | No                                                                                    |
| Playwright results and reports                        | No. Ignore `test-results/` and `playwright-report/` in the root `.gitignore`.         |
| `node_modules/`                                       | No                                                                                    |
| Actual `.env` files                                   | No                                                                                    |

Generated artifacts must be reproducible and checked for drift in CI. Never hand-edit generated
files. Verify `**/playwright/.auth/` is ignored before saving session state.

| Setting                                                                                                                                                     | Decision                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Default branch                                                                                                                                              | `main`                                      |
| Permanent `develop` branch                                                                                                                                  | No                                          |
| Changes through pull requests                                                                                                                               | Yes                                         |
| Required CI checks                                                                                                                                          | All [three CI jobs](#main-ci-jobs)          |
| [GitHub ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) | `Protect main`, active on `main`            |
| Bypass list                                                                                                                                                 | Empty, including administrators             |
| Require branches up to date before merging                                                                                                                  | Yes                                         |
| Require linear history                                                                                                                                      | Yes                                         |
| Delete `main`                                                                                                                                               | Blocked                                     |
| Require signed commits                                                                                                                                      | No initially                                |
| Merge strategy                                                                                                                                              | Squash merge                                |
| Merge commits                                                                                                                                               | Disabled                                    |
| Rebase merging                                                                                                                                              | Disabled                                    |
| Delete merged branches                                                                                                                                      | [Automatic cleanup](#merged-branch-cleanup) |
| Force pushes to `main`                                                                                                                                      | Disabled                                    |
| Required human approvals                                                                                                                                    | `0` initially                               |
| Automatic PR merging                                                                                                                                        | Disabled initially                          |

Keep the existing checks required until all replacement checks pass on the reviewed PR head. Require
the three stable names from GitHub Actions together. Verify that failures block merging.
[GitHub requires recent successful checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
within the previous seven days.

Use GitHub Flow, short-lived branches, Conventional Commits, native Git hooks and GitHub Actions.
Open PRs ready for review by default. Open a draft only when the maintainer explicitly requests it.
Move personal tracking into Taskimum once usable. Keep checks mandatory even with one maintainer.

Start the application at [SemVer](https://semver.org/#is-v123-a-semantic-version) `0.1.0`. Create
[annotated Git tags](https://git-scm.com/docs/git-tag) and GitHub Releases manually for every
release. Use the tag message `Release Taskimum v<version>`, starting with `Release Taskimum v0.1.0`.
Use `v<version>` for Git tags and `Taskimum v<version>` for release titles, starting with `v0.1.0`
and `Taskimum v0.1.0`.

Maintain the root `CHANGELOG.md` manually with an `Unreleased` section.

- Update `Unreleased` in the same PR as new features, user-visible fixes, breaking changes and
  configuration or migration changes that affect users.
- Add security fixes only at public disclosure. If the fix has already shipped, update the affected
  release entry.
- Skip internal refactoring, test and CI improvements, and routine dependency updates unless they
  affect users.
- At release time, move the accumulated entries into the new version section and keep `Unreleased`
  for future changes.

Reuse each release summary as the GitHub Release notes. Use `Added`, `Changed`, `Deprecated`,
`Removed`, `Fixed` and `Security` in that order, omitting empty sections. Highlight breaking changes
and required migration steps. Exclude personal information. Reconsider Release Please when
automation is useful.

Use ADRs for material architectural changes when needed. Use the [GNU AGPL](../../LICENSE)
(`AGPL-3.0-only`).

### Merged branch cleanup

Keep
[automatic head branch deletion](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-the-automatic-deletion-of-branches)
enabled on GitHub. Run `git config --local fetch.prune true` once per clone.
[Fetch pruning](https://git-scm.com/docs/git-fetch#_pruning) removes stale remote-tracking
references. Only the clone running the merge command gets automatic local cleanup.

1. After merge approval, fetch `origin`. Verify both branches belong to this repository and the PR
   targets `main`. Never delete `main`. Require a clean working tree, no other worktree using the
   source branch and an exact match between its local tip, remote tip and reviewed PR head SHA. Stop
   and report any mismatch.
2. From the repository root, use [GitHub CLI](https://cli.github.com/manual/gh_pr_merge) to merge
   the reviewed commit and remove the branch locally and remotely.

   ```sh
   gh pr merge <number> --squash --subject "$validated_title" --match-head-commit <reviewed-sha> --delete-branch
   ```

3. Confirm GitHub reports the PR merged. Fetch `origin`, switch to `main`, fast-forward with
   `git merge --ff-only origin/main` and verify both branch copies are gone.

For merges made elsewhere or incomplete cleanup, confirm the PR merged into this repository’s `main`
and its squash commit is on `origin/main`. With a clean worktree on `main`, delete only the same
repository’s local PR branch if it is unused by other worktrees and still points to the exact merged
PR head SHA. Use [`git branch -D <branch>`](https://git-scm.com/docs/git-branch) when squash history
prevents normal deletion. A missing upstream alone is insufficient.

## GitHub issue management

Enable GitHub Issues for public feedback. Use milestones for planned releases. Assign issues
manually. Disable automatic assignment and automatic closure of stale issues. Disable the wiki and
maintain documentation in the repository.

Start with these labels.

- Type — `bug`, `enhancement`, `documentation`
- Resolution — `duplicate`, `invalid`, `wontfix`
- Triage — `needs triage`, `needs information`
- Priority — `priority: high`

## Contributor guidance and templates

Keep the repository public and allow forks. Set
[pull request access](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/disabling-pull-requests)
to **Collaborators only**. Invite no collaborators initially. The maintainer continues to use PRs
and required checks.

In the root `CONTRIBUTING.md`, explain that Taskimum accepts bug reports, feature requests and
[private security reports](#private-vulnerability-reporting) but does not accept external code
contributions. Cover setup, conventions, Git hooks, testing and the maintainer PR workflow. Warn
users in the guide and templates to omit credentials and personal information.

- Use
  [GitHub issue forms](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/configuring-issue-templates-for-your-repository)
  in `.github/ISSUE_TEMPLATE/bug-report.yml` and `.github/ISSUE_TEMPLATE/feature-request.yml`.
  Require only essential fields.
- In `.github/ISSUE_TEMPLATE/config.yml`, set `blank_issues_enabled: true` and use `contact_links`
  to direct security reports to [private reporting](#private-vulnerability-reporting).
- Keep
  [`.github/pull_request_template.md`](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository)
  short. Ask for a summary, testing and related issues. Require the
  [Skills used](../../.github/pull_request_template.md#skills-used) section in every PR description,
  including PRs created through the CLI. Include a checklist item for applicable
  [changelog updates](#version-control).

## Local hooks and editor

Document manual activation in the root `CONTRIBUTING.md`. The root command `pnpm hooks:install` runs
[`git config --local core.hooksPath .githooks`](https://git-scm.com/docs/git-config#Documentation/git-config.txt-corehooksPath)
for the current repository only. Warn before replacing a custom hook path. Never activate hooks
automatically during `pnpm install`.

Use native Git hooks without additional hook dependencies. Keep pre-commit checks fast and
non-destructive. GitHub Actions remains mandatory.

Track the files in `.githooks/` with mode `100755`. When adding hooks on Windows, use
[`git add --chmod=+x .githooks`](https://git-scm.com/docs/git-add). CI verifies the committed modes
with [`git ls-tree`](https://git-scm.com/docs/git-ls-tree) before testing hook behavior.

### Checkout and merge reminders

Share notification logic between two native Git hooks.

- [`.githooks/post-checkout`](https://git-scm.com/docs/githooks#_post_checkout) compares the
  previous and current commits after a branch switch. Skip individual file checkouts.
- [`.githooks/post-merge`](https://git-scm.com/docs/githooks#_post_merge) checks changes after a
  successful merge, including pulls that use merge.

Show reminders only for relevant changes. Neither hook may block Git operations, install
dependencies or skills, run `db:push`, modify a database or edit files automatically.

| Changed files                                                                 | Reminder                                                                                                                                                                                 |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm-lock.yaml`                                                              | Review dependency changes, then run `pnpm install --frozen-lockfile`.                                                                                                                    |
| `skills-lock.json`                                                            | Review the lock diff, then follow the [manual frozen restore guide](../development/skills.md#manual-installation-and-verification).                                                      |
| [Environment templates](04-configuration.md#environment-template-consistency) | Run `pnpm env:check`.                                                                                                                                                                    |
| `apps/api/src/db/schema/`                                                     | Review the schema changes and local database state. If needed, run [`pnpm db:push`](04-configuration.md#development-database-push) manually against the disposable development database. |

### Pre-push checks

Run these checks in order in [`.githooks/pre-push`](https://git-scm.com/docs/githooks#_pre_push).
Stop on the first failure, block the push and explain how to resolve it. Never automatically edit
files.

1. Inspect every remote destination. Reject the entire push if any update targets `refs/heads/main`,
   including force pushes, deletions and pushes from differently named branches.
2. Require the checked-out branch and commit. If any update would send another branch or commit,
   stop and ask the maintainer to switch first. Allow deletion of other remote branches without
   running checks for deleted refs.

Aim for under 200 ms in the hook, excluding network time. Never install dependencies in hooks. Run
type checks and unit tests in [CI](#ci). Keep GitHub branch protection independent of hooks.

Keep production builds, integration tests and browser E2E tests out of local Git hooks. Run them
manually or through the [required CI and release checks](09-testing.md#playwright-projects).

### Pre-commit branch guard

In `.githooks/pre-commit`, block direct commits on `main`. Allow feature branches and a detached
HEAD during rebases. Explain how to create a branch with `git switch -c feature/my-change`. Never
create or switch branches automatically.

### Commit messages

Limit commit types to `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`,
`chore` and `revert`.

Use `type(scope): Description` for
[Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/) subjects. Require all three
parts. Start the description with an uppercase letter and omit the trailing period. Encourage
imperative wording. Limit the entire first line to 100 characters, as in
`feat(tasks): Add recurring tasks`.

Use exactly one lowercase kebab-case scope. Allow letters and digits separated into words by single
hyphens. Reject spaces, underscores, dots and slashes. Choose the affected area without a fixed
allowlist, for example `task-editor`. Use `repo` for repository-wide changes.

Support `!` immediately before the colon and the `BREAKING CHANGE:` footer. Include migration
instructions when users must take action to upgrade.

Use the native `.githooks/commit-msg` hook without additional dependencies. Validate only the first
line. Exempt Git-generated subjects beginning with `Merge`, `Revert`, `fixup!`, `squash!` or
`amend!` followed by a space. Leave optional bodies outside subject validation. Reject invalid
subjects with a clear explanation and valid examples. Never rewrite the message automatically.

### Pre-commit checks

Keep installed skills optional for contributors. Verify them before agent use and after restore
through the [skill guide](../development/skills.md), outside pre-commit.

Run Biome formatting, linting and [assists](05-coding-conventions.md#sorting-actions) on applicable
staged files. Block commits on pending assists such as `useSortedKeys` and on Info diagnostics, even
when the [Biome CLI](https://biomejs.dev/reference/cli/) exits successfully. Apply the
[source conventions](../../scripts/check-conventions.mts) to staged application code and scripts and
run the same checks in `pnpm lint`. Run markdownlint on staged Markdown, [CSpell](#spell-checking)
on applicable staged files and LF checks on staged text files. Apply the shared
[Astryx source checks](11-ai-agents.md#astryx-workflow) to staged web source and stylesheets. Leave
the production build and Doctor to the explicit local workflow. Run
[environment checks](#environment-checks) on every commit. Aim for 1–3 seconds total.

Read the staged contents from Git’s index, including added and renamed files. Respect `.gitignore`
and tool exclusions. Never auto-fix, rewrite, restage or disturb unstaged work. Block the commit on
failed checks or missing required tools and explain how to resolve the problem.

Verify Windows and Linux handling of spaces, special characters, renames and partial staging. Test
both a staged error corrected only in the working tree and a clean staged file with an unstaged
error.

### Environment checks

Run the read-only `pnpm env:check` through `scripts/check-env.mts` for both applications. Report all
mismatches together by file, line, variable name where safe and reason. Never print private lines or
values. Update private files manually. Hooks must never modify environment files.

- On every commit, check the structure of each existing private file against its
  [template](04-configuration.md#environment-template-consistency). Missing private files block only
  commands that require them.
- At commit time and in CI, check committed templates against the corresponding Zod definitions and
  documentation. Flag missing, duplicate, obsolete or undocumented settings. CI must work without
  contributors’ private files.
- Validate effective values before deployment and at startup. Allow platform-provided values without
  requiring physical files.

### Spell checking

Use `cspell` as a root development dependency. Configure
[CSpell](https://cspell.org/docs/Configuration) in root `cspell.config.jsonc` with
`language: "en-US"` and a shared project dictionary. Recommend Code Spell Checker in
`.vscode/extensions.json`. Keep automatic corrections disabled.

Keep all vocabulary in `cspell.config.jsonc`. Add project names, technical terms and identifiers to
the alphabetically sorted `words` array. Use
[file overrides](https://cspell.org/docs/Configuration/overrides) for exceptional strings such as
test data and regular expression fragments. Correct misspellings. Do not use inline CSpell
directives or exclude files to silence errors.

Use the same rules in the editor, pre-commit hook and CI. Check Markdown including inline code and
fenced code blocks, TypeScript, TSX, CSS, English translations and tests. Exclude generated files,
build output, dependencies, lockfiles and environment files containing secrets.

Check all applicable files in CI. The [CSpell CLI](https://cspell.org/docs/api/cspell) accepts
staged text through `stdin://<path>`.

### Biome Git integration

Use these settings for root `biome.json`.

| Setting             | Value    |
| ------------------- | -------- |
| `vcs.enabled`       | `true`   |
| `vcs.clientKind`    | `"git"`  |
| `vcs.useIgnoreFile` | `true`   |
| `vcs.defaultBranch` | `"main"` |

Omit `vcs.root`. Biome looks for Git files in the directory containing `biome.json`, which is the
repository root.

Apply the [Biome file scope](05-coding-conventions.md#biome-file-scope) to
[pre-commit checks](#pre-commit-checks). Keep automatic edits on explicit editor save. Check the
entire applicable codebase in GitHub Actions.

[Biome VCS guide](https://biomejs.dev/guides/integrate-in-vcs/) and
[CLI reference](https://biomejs.dev/reference/cli/).

### VS Code integration

Keep optional VS Code project settings in `.vscode/settings.json` and extension recommendations in
`.vscode/extensions.json`. Keep personal preferences out. Debug and task files remain proposals.

- Use Biome as the default formatter for supported project files with `editor.formatOnSave: true`.
  Keep formatting rules in root `biome.json`.
- Keep `js/ts.experimental.useTsgo: true` alongside the workspace TypeScript SDK path.
- Under `editor.codeActionsOnSave`, use `"explicit"` for `source.fixAll.biome`,
  `source.organizeImports.biome` and approved sorting actions within their
  [allowed scopes](05-coding-conventions.md#sorting-actions). Apply safe fixes only. Never enable
  automatic unsafe fixes.
- Ctrl+S or File → Save triggers these actions. Auto Save does not trigger explicit actions. Format
  on save is a separate setting. Recheck [DEF-014](deferred-decisions.md#deferred-decisions) before
  expanding sorting.

[VS Code save actions](https://code.visualstudio.com/docs/editing/refactoring) and
[Biome editor integration](https://biomejs.dev/configuration/editors/).

## Markdown linting

Use markdownlint’s default rule set with the approved settings for MD004, MD013, MD018, MD019 and
MD033 below. Keep all other rules at their defaults. If a rule conflicts with Biome or a Taskimum
documentation requirement, document the example and obtain approval before adding an exception.

Use `markdownlint-cli2` as a root development dependency. Keep one root `.markdownlint-cli2.jsonc`
with the rules below in `config`. Set `ignores` to `["apps/web/AGENTS.md"]` because Astryx and
Next.js regenerate their sections during upgrades. Keep the root `AGENTS.md` checked.

Recommend the markdownlint VS Code extension. Disable automatic markdownlint fixes in the editor and
run checks without automatic fixes in GitHub Actions. Require CI to pass. Biome owns formatting.

### Markdown line length

Use the same 100-column width for Markdown and Biome prose wrapping.

```json
{
  "MD013": {
    "line_length": 100,
    "heading_line_length": 100,
    "tables": false,
    "code_blocks": false
  }
}
```

[MD013 reference](https://github.com/DavidAnson/markdownlint/blob/main/doc/md013.md).

### Markdown list markers

Set `"MD004": { "style": "dash" }` to require `-` for unordered lists at every nesting level.

[MD004 reference](https://github.com/DavidAnson/markdownlint/blob/main/doc/md004.md).

### Inline HTML

Set `"MD033": { "allowed_elements": ["details", "summary"] }` for collapsible sections. Use native
Markdown elsewhere.

[MD033 reference](https://github.com/DavidAnson/markdownlint/blob/main/doc/md033.md).

### Heading spacing

Set `"MD018": true` and `"MD019": true` to require exactly one space after the opening hash marks in
Markdown headings. Review possible false positives such as GitHub issue references manually.

[MD018](https://github.com/DavidAnson/markdownlint/blob/main/doc/md018.md) and
[MD019](https://github.com/DavidAnson/markdownlint/blob/main/doc/md019.md).

## CI

Name the workflow `CI` and place it in `.github/workflows/ci.yml`. Use these
[GitHub Actions triggers](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).

| Event               | When to run                                                       |
| ------------------- | ----------------------------------------------------------------- |
| `pull_request`      | When a PR targeting `main` opens, reopens or receives new commits |
| `workflow_dispatch` | On manual request                                                 |

Run automatic CI only on PRs. Skip post-merge and scheduled runs. Use
[concurrency groups](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency)
scoped to the workflow and PR number. Cancel superseded runs only for the same PR. Give each manual
run a unique group.

Keep automatic [Playwright artifact uploads](09-testing.md#playwright-diagnostics-and-reports)
disabled pending security review. Once cleared, upload only for failed runs and retain artifacts for
seven days.

### CI runners

Use
[GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
with explicit OS versions. Default to x64. Leave self-hosted runners disabled initially.

| Runner             | Schedule                                                                      | Coverage                                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `ubuntu-24.04`     | Every PR targeting `main` and manual CI runs                                  | Three parallel checks                                                                                                                |
| `windows-2025`     | Before each release and on manual request                                     | Clean dependency installation, TypeScript, Biome and formatting, unit tests, production builds, Git hooks and cross-platform scripts |
| `ubuntu-24.04-arm` | Manual only, required before ARM64 Raspberry Pi deployment. Skip routine PRs. | Verify dependency installation, native dependencies, production builds and application startup                                       |

### Compatibility workflow

Run `.github/workflows/compatibility.yml` manually with
[`workflow_dispatch`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onworkflow_dispatchinputs).
Offer a dropdown with `Windows`, `ARM64` and `Both`. Run the selected checks from the
[CI runners](#ci-runners) table in parallel when both are selected. Never deploy automatically from
this workflow.

Reuse a successful result only for the same platform and commit SHA. If the SHA changes, rerun the
required checks.

### Release and deployment compatibility checklist

Use this manual checklist for the MVP. For a combined release and deployment, complete both
applicable checks.

- [ ] Identify the full commit SHA for each release or deployment.
- [ ] Before release, verify that Windows passed for the release SHA.
- [ ] Before ARM64 deployment, verify that ARM64 passed for the deployment SHA.
- [ ] Before Raspberry Pi deployment, confirm
      [testing on the target device](#hosting-and-recovery-direction).
- [ ] Stop if a required result is missing, belongs to another commit or has an unresolved failure.
      Run the required checks and verify the results before proceeding.

If one job fails, let the other finish. Disable automatic retries for compatibility jobs. Allow
manual reruns after temporary infrastructure failures.

### Main CI jobs

Require three independent Linux jobs. Manual runs execute the full suite. Use them to verify the
exact release or deployment commit and to investigate suspected infrastructure regressions. Keep
deployment separate.

- `verify` runs Biome, markdownlint, CSpell, environment checks, peer checks, audits, generated
  contract and boundary checks, TypeScript and unit tests. Run hook regressions, workflow checks and
  Renovate validation for changes to the respective tools, their inputs or CI itself.
- `integration` checks Fastify timeouts, database migrations, permissions, API integration and
  [database cancellation](09-testing.md#database-cancellation-tests).
- `e2e` checks production builds and Chromium. Use
  [headless shell](https://playwright.dev/docs/browsers#chromium-headless-shell) with
  `pnpm exec playwright install --only-shell chromium`. Verify system libraries and fonts on fresh
  runners. Add `--with-deps` if required. In both database jobs overlap the pinned PostgreSQL
  download with setup and verify it before starting separate disposable databases.

Use separate disposable PostgreSQL 19 instances, synthetic credentials and distinct identities for
authentication verification. Supply synthetic `INITIAL_OWNER_EMAIL` in browser and startup jobs and
set `INITIAL_REGISTRATION_MODE` explicitly for each fresh scenario. Provision isolated,
[checksum-verified Mailpit 1.35.1](#local-environment) for browser authentication as well as
integration tests. Never depend on external SMTP. Clean up fixtures after success or failure. Apply
[credential-safe diagnostics](09-testing.md#playwright-diagnostics-and-reports).

On PRs compare the checked-out merge with its verified base parent. Include both sides of renames
and deletions. Combine the repository checks below when those files change together. Run all checks
for other mixed changes, unknown paths or an uncertain comparison. Keep the
[required workflow active](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
and skip irrelevant steps before downloads.

For these repository changes, use only `verify` after checkout and scope selection.

- Check Markdown and spelling for documentation, including the root `CHANGELOG.md`. Include
  environment validation for `docs/planning/04-configuration.md`.
- Check `.vscode/settings.json` and `.vscode/extensions.json` with Biome when either changes.
- For `cspell.config.jsonc`, `.markdownlint-cli2.jsonc` or `biome.json`, run `pnpm quality` and
  `pnpm check:hooks --committed`. These cover the checks above and exercise the changed rules
  against the repository and staged fixtures. For Git hook changes, also run `pnpm typecheck:ci`.

For other changes, select checks by their effect on the application.

- Validate Renovate configuration alone without application tests.
- For web presentation alone skip integration. For API tests alone skip browser tests.
- Cover runtime, contracts, database, dependencies and shared configuration with all application
  checks. Run all checks for workflow changes.

Measure setup, queue and execution separately. Aim for initial feedback in 10–20 seconds,
documentation PRs in 10–25 seconds and ordinary application PRs in 35–60 seconds. Investigate
repeated runs over 90 seconds. Compare median and 90th percentile over ten representative runs.
Collect timings during ordinary development. Compare runs with the same test coverage. Track the
[silent connection tests](../../apps/api/tests/integration/check-cancellation.ts) separately within
`integration`. Keep all three scenarios running concurrently at full duration. Monitor
authentication tests and expanded browser coverage at M1. Reassess how jobs are split if runs
repeatedly exceed these targets.

### CI job timeouts

Set
[`timeout-minutes`](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idtimeout-minutes)
per job to stop stalled runs. Reassess the limits if normal runs approach them. Refresh uncached
Windows and ARM64 timings when each platform next runs in the
[Compatibility workflow](#compatibility-workflow).

| Job                               | Maximum minutes |
| --------------------------------- | --------------- |
| `verify`                          | 5               |
| `integration`                     | 5               |
| `e2e` including production builds | 10              |
| Windows compatibility             | 10              |
| ARM64 compatibility               | 5               |

### CI caching

Keep pnpm store caching off in CI and Compatibility. Set `package-manager-cache: false` on
[actions/setup-node](https://github.com/actions/setup-node) and leave
[pnpm/action-setup caching](https://github.com/pnpm/action-setup#cache) disabled. Do not run a
separate cache refresh workflow. Use `pnpm install --frozen-lockfile` once per job that needs
dependencies. As dependencies grow, compare total cache restore, installation and save time with
uncached installation time when
[reassessing caching](deferred-decisions.md#open-planning-questions).

Do not cache `node_modules`, Next.js build output or
[Playwright browser binaries](https://playwright.dev/docs/ci#caching-browsers). Disable incremental
TypeScript checks in CI initially and exclude `.tsbuildinfo` from CI caches. Keep local incremental
checking enabled. Never cache test databases, environment files or secrets.

### Pull request titles

The maintainer runs `node scripts/check-subject.mts` with `PR_TITLE` set to the proposed title
before opening a PR. Check the published title after creation and again before squash merging,
including Renovate PRs. Read the current title and head SHA with
[gh pr view](https://cli.github.com/manual/gh_pr_view). Pass the validated title as a literal
argument to `--subject` and pin the reviewed commit as in [branch cleanup](#merged-branch-cleanup).
Never evaluate titles as shell code or apply local Git subject exemptions. Stop on a mismatch.
GitHub UI merges can bypass these local checks. Keep the PR title as the default
[squash commit subject](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/configuring-commit-squashing-for-pull-requests).

### CI security

Keep
[GitHub secret scanning and push protection](https://docs.github.com/en/code-security/concepts/secret-security/secret-scanning)
enabled for this public repository. Coverage depends on supported patterns. In `verify`, check
workflows with [actionlint](https://github.com/rhysd/actionlint) for syntax and expressions and
[zizmor](https://docs.zizmor.sh/usage/) in offline mode for unsafe permissions and workflow
practices. Verify release archives by SHA-256 before use. Offline checks do not monitor new
advisories.

In
[GitHub Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository),
select **Require approval for all external contributors** for fork PR workflows. Review workflow and
script changes before approving execution. Run maintainer PR checks automatically. Use read-only
default workflow permissions and disable **Allow GitHub Actions to create and approve pull
requests**.

Use GitHub-hosted runners and `pull_request` for contributor code. Avoid `pull_request_target` for
CI. Set workflow permissions to `contents: read` only. Grant no repository write access and set
[`persist-credentials: false`](https://github.com/actions/checkout) on checkout. Use temporary,
isolated test credentials and never expose production secrets to CI.

Follow
[GitHub’s security guidance](https://docs.github.com/en/actions/reference/security/secure-use). Pin
every external action to a full commit SHA and include its readable version in a comment. Minimize
third-party actions and review each before use. Automate workflow dependency updates through pull
requests with manual review.

[Dependabot](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-alerts)
does not alert on SHA-pinned actions. Alongside Renovate, enable
[release notifications](https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications)
for each external action's repository. Review the
[GitHub Advisory Database](https://github.com/advisories) weekly for affected actions. Investigate
critical security updates immediately, independently of routine update PRs. Avoid paid monitoring
services.

## Private vulnerability reporting

Enable
[GitHub private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)
for the public repository. In the root `SECURITY.md`, direct reporters to that channel, discourage
public issues for vulnerabilities and omit personal email addresses.

Use best-effort response targets, without contractual guarantees or a fixed resolution deadline.

- Acknowledge reports within 7 days of receipt and complete an initial assessment within 14 days of
  receipt.
- Prioritize critical vulnerabilities immediately.
- Update the reporter every 30 days while the issue remains unresolved.

If a vulnerability is reported publicly, prioritize investigation and direct the reporter to the
private channel. Preserve the report privately and remove sensitive details from public view where
possible. Avoid publicly confirming exploit details before a fix is available.

Coordinate disclosure with the reporter before publishing a GitHub security advisory. Do not offer a
bug bounty initially.

### Security update communication

Use GitHub Security Advisories and release notes as the primary channels for security updates. Every
published advisory must identify affected versions, severity, potential impact, the fixed version
and upgrade instructions. Include temporary workarounds when available.

### Supported versions

During the MVP, provide security fixes only for the latest release. Users on older releases must
upgrade. Do not backport fixes or offer long-term support (LTS). Fix confirmed vulnerabilities in
the development branch as well.

## Dependency updates

Use
[Mend Renovate Community Cloud](https://docs.mend.io/renovate/latest/mend-renovate-cloud-resource-tiers)
only while free. Before installation, verify pricing, free-tier limits and
[requested permissions](https://docs.renovatebot.com/security-and-permissions/), including workflow
write access and read access to Dependabot alerts. Limit the GitHub App to Taskimum. If free use
becomes unavailable or insufficient, pause and review alternatives under the
[cost policy](../../AGENTS.md#cost-policy). Continue manual dependency reviews and CI audits while
[Renovate access and compatibility](deferred-decisions.md#open-planning-questions) remain
unverified.

Use one `.github/renovate.jsonc` for the entire monorepo. Run
[strict configuration validation](https://docs.renovatebot.com/config-validation/) in CI with the
digest-pinned `ghcr.io/renovatebot/renovate:45.50.3` image. Mount only the configuration, read-only,
and disable container networking.

| Setting                                                                                          | Policy                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `extends`                                                                                        | [`config:recommended`](https://docs.renovatebot.com/presets-config/#configrecommended), including the dependency dashboard |
| `timezone`                                                                                       | `"UTC"`                                                                                                                    |
| [`schedule`](https://docs.renovatebot.com/key-concepts/scheduling/)                              | `["* * * * 1"]` for routine updates all day Monday                                                                         |
| `minimumReleaseAge`                                                                              | `"1 day"` for routine version updates                                                                                      |
| [`lockFileMaintenance`](https://docs.renovatebot.com/configuration-options/#lockfilemaintenance) | `enabled: true` with its own `schedule: ["* * 1 * *"]` for the entire first day of each month                              |
| [`prConcurrentLimit`](https://docs.renovatebot.com/configuration-options/#prconcurrentlimit)     | `5` open routine pull requests at once                                                                                     |
| [`prHourlyLimit`](https://docs.renovatebot.com/configuration-options/#prhourlylimit)             | `2` new routine pull requests per hour                                                                                     |
| `automerge`                                                                                      | `false`                                                                                                                    |

Use [Renovate](https://docs.renovatebot.com/configuration-options/) as the primary updater for
application dependencies and
[GitHub Actions](https://docs.renovatebot.com/modules/manager/github-actions/). Use it for related
package groups, framework upgrade reminders and lockfile maintenance. Require CI and manual review
before merging.

Keep Dependabot alerts enabled where supported. Avoid duplicate routine version-update pull requests
from Dependabot. Track
[automated advisory monitoring and workflow lockfiles](deferred-decisions.md#open-planning-questions)
as independent decisions.

### Renovate naming

Use `branchPrefix: "renovate/"` and `semanticCommits: "enabled"`. Apply the
[commit rules](#commit-messages) to generated subjects and PR titles. Set
`semanticCommitType: "chore"` for routine updates and `"fix"` for security fixes. Set
`semanticCommitScope: "deps"` except for GitHub Actions, which use `"ci"`.

Exclude `:semanticPrefixFixDepsChoreOthers` from `config:recommended` using `ignorePresets`.
Otherwise the preset labels routine runtime updates as fixes.

Set
[`commitMessageLowerCase: "never"`](https://docs.renovatebot.com/configuration-options/#commitmessagelowercase)
to preserve capitalization. Start descriptions with an uppercase verb, as in
`chore(deps): Update React dependencies` and `fix(ci): Update GitHub Actions`.

### Renovate update groups

Keep major updates separate from minor and patch updates in every
[group](https://docs.renovatebot.com/configuration-options/#groupname). Prioritize security fixes
independently of routine batches.

| Dependencies                             | Pull request policy                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------- |
| Next.js, Playwright, TypeScript, Biome   | One dedicated PR per tool. Review relevant skills for Next.js and Playwright.      |
| React, React DOM and their type packages | Update together.                                                                   |
| Astryx Design                            | Group its packages and review migration requirements.                              |
| Fastify and its plugins                  | Group compatible updates.                                                          |
| Database tooling                         | Group compatible updates. Check Drizzle ORM, Drizzle Kit and Postgres.js together. |
| GitHub Actions                           | Group action updates together.                                                     |
| Remaining dependencies                   | Group minor and patch updates together. Separate PRs for major updates.            |

Keep `@types/node` on the selected Node.js runtime major.

### Security updates

Keep Renovate’s default
[`vulnerabilityAlerts.vulnerabilityFixStrategy`](https://docs.renovatebot.com/configuration-options/#vulnerabilityalertsvulnerabilityfixstrategy)
of `"lowest"`. Propose the earliest eligible version that fixes the vulnerability to minimize
unrelated changes.

Review
[supported vulnerability alerts](https://docs.renovatebot.com/configuration-options/#vulnerabilityalerts)
as soon as they are available. Keep security PRs separate from routine updates and outside the
weekly schedule. Require passing CI and manual review. Never merge automatically.

Keep pnpm’s [8-hour minimum release age](04-configuration.md#workspace-toolchain) by default. Leave
[`toolSettings.minimumReleaseAgeExcludeSecurityUpdates`](https://docs.renovatebot.com/configuration-options/#toolsettingsminimumreleaseageexcludesecurityupdates)
at `false`. If waiting poses greater risk, assess the advisory and affected versions and obtain
explicit approval for a temporary exception limited to the specific fix. Avoid permanent package
exemptions.

## Logging

Follow the [application-specific console policy](05-coding-conventions.md#console-logging).

| Area                         | Policy                                 |
| ---------------------------- | -------------------------------------- |
| Fastify logging              | Permanent, configurable Pino logging   |
| Next.js server logging       | Permanent, meaningful diagnostics      |
| Browser debugging            | Temporary, remove before commit        |
| Browser error logging        | Permanent where justified              |
| Development-only diagnostics | Explicit environment checks            |
| Expected validation errors   | UI feedback rather than console errors |
| Global console removal       | Not initially                          |
| Custom frontend logger       | Not initially                          |
| Sensitive data               | Never log                              |
| Log retention                | Limited and configurable               |
| Log rotation                 | Required for persistent container logs |

Use [Fastify’s built-in Pino logger](https://fastify.dev/docs/latest/Reference/Logging/) with
structured JSON on stdout. Configure verbosity through
[LOG_LEVEL](04-configuration.md#api-variables-from-planning). No additional logging dependencies or
application-managed files. Infrastructure handles rotation.

Record the server-generated request ID, HTTP method, route template, status code and duration. Never
log the raw URL because it can contain identifiers or query secrets. Log the route as `"unmatched"`
only when no route matches. Keep the route template when a matched endpoint returns `404` for a
missing resource.

Exclude request and response bodies, task descriptions, comments and document contents. Redact
cookies, authorization headers, OTPs, tokens, session IDs, credentials and other secrets. See
[request logging tests](09-testing.md#request-logging-tests).

## Monitoring and privacy

Use the [internal liveness and readiness checks](03-architecture.md#health-and-readiness), including
their logging exceptions. Use [application logs](#logging),
[Next.js error boundaries](04-configuration.md#nextjs) and shared Raspberry Pi infrastructure
monitoring. Monitor application availability and readiness, CPU, memory, disk use, PostgreSQL
availability and connections, backup and cleanup job failures, certificate expiry and repeated
application errors. Notify the operator when a backup fails, including a manual backup. Use existing
self-hosted monitoring without paid services.

Disable external error tracking, product analytics and session recording. Disable external telemetry
wherever configurable.

## Database workflow

1. **Development** — Commit the TypeScript schema and configuration. Use
   [Drizzle Kit Push](https://orm.drizzle.team/docs/drizzle-kit-push) for disposable local data
   only. Do not accumulate intermediate migrations.
2. **First release** — Generate and test one clean initial baseline from the complete schema. The
   packaging and tracking format remain open.
3. **After release** — The upgrade strategy is undecided. Resolve
   [DEF-038](deferred-decisions.md#deferred-decisions) before keeping important data or preparing
   the first release, whichever comes first.

## Migration execution

Use
[Drizzle's migration file reader](https://github.com/drizzle-team/drizzle-orm/blob/0.45.4/drizzle-orm/src/migrator.ts)
and a Taskimum transaction wrapper on one
[reserved Postgres.js connection](https://github.com/porsager/postgres#reserve). The reservation
lacks the full client interface required by Drizzle's built-in migrator. Before checking pending
migrations, acquire a
[session advisory lock](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
with `pg_try_advisory_lock`. If unavailable, exit immediately with a clear error. Hold the lock
through commit or rollback and close the session on every exit path. Never resume on a replacement
connection after a disconnect. Recheck session identity, lock continuity and rollback on upgrades.

Create the tracking table and apply all pending transactional migrations and their records in one
[transaction](https://www.postgresql.org/docs/current/tutorial-transactions.html). Commit only when
the entire batch succeeds. Run nontransactional operations separately. Require explicit review and a
recovery plan for operations that cannot run in a transaction, such as
[concurrent index creation](https://www.postgresql.org/docs/current/sql-createindex.html).

Log each migration's filename, duration and outcome. On failure, stop immediately, roll back the
entire transactional batch and report the error. Do not retry automatically. Halt production
deployment on failure.

### Registration deadline migration

When upgrading an existing [OTP accounting table](03-architecture.md#otp-coordination), use the
[maintenance isolation and drain steps](04-configuration.md#otp-secret-rotation). Block restarts and
new requests, drain all API and CLI operations, including registrations between consumption and
account creation, and confirm isolation before modifying rows. Stop if isolation is uncertain.

For an upgrade from the previous schema, use the following changes in the
[migration transaction](#migration-execution). Preserve rate-limit histories and copy the exact
deadline only for a matching live registration.

```sql
ALTER TABLE otp_limits ADD COLUMN registration_expires_at timestamptz;

UPDATE otp_limits AS limits
SET registration_expires_at = v.expires_at
FROM verifications AS v
WHERE limits.registration_verification_id = v.id
  AND v.kind = 'registration' AND v.expires_at > clock_timestamp();

UPDATE otp_limits SET registration_verification_id = NULL
WHERE registration_verification_id IS NOT NULL AND registration_expires_at IS NULL;

ALTER TABLE otp_limits DROP CONSTRAINT otp_limits_registration,
  ADD CONSTRAINT otp_limits_registration CHECK (
    (registration_verification_id IS NULL AND registration_expires_at IS NULL)
    OR (scope = 'email' AND registration_verification_id IS NOT NULL
        AND registration_expires_at IS NOT NULL)
  );
```

Reapply and verify [runtime permissions](04-configuration.md#permission-provisioning). Confirm
migration success and compatible application versions before clearing maintenance mode. Reopen
traffic only after successful startup checks.

## Production deployment

Require manual deployment approval for the MVP. Disable automatic application updates. Use Docker
Compose for Raspberry Pi hosting and versioned, reproducible release images tied to the
[verified commit](#release-and-deployment-compatibility-checklist). Keep the application independent
of the hosting provider. Before automating deployments, revisit
[post-merge CI](deferred-decisions.md#open-planning-questions).

Complete the [configuration review](12-implementation-plan.md#configuration-review) and validate
effective settings before startup. After deployment verify internal
[liveness and readiness](03-architecture.md#health-and-readiness). Stop and investigate any failure
before proceeding. Follow the [migration recovery policy](#production-migrations).

## Production migrations

Require explicit review before destructive schema changes. Verify that a
[recoverable backup](#hosting-and-recovery-direction) is available before each production migration.
Never automatically reverse applied migrations. Prefer a new corrective migration for production
fixes.

## Hosting and recovery direction

Support self-hosting from the MVP and keep managed hosting possible without requiring a particular
provider. Apply the same [network isolation rules](08-security.md#network-isolation) to either
model.

Before deployment, test memory usage and performance on the target Raspberry Pi. The ARM64 runner
cannot establish how well Taskimum runs on that device.

| Area                            | Plan                                                                                                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backup ownership                | Shared Pi infrastructure                                                                                                                                                                                                              |
| PostgreSQL backups              | Native `pg_dump` and `pg_restore`                                                                                                                                                                                                     |
| Backup format                   | Custom PostgreSQL archive                                                                                                                                                                                                             |
| Backup management               | Restic, pending verification                                                                                                                                                                                                          |
| Backup initiation               | Manual by default. Automatic backups are disabled unless the operator explicitly enables and configures a schedule. Manual backups remain available. Production migrations verify a recoverable backup exists without triggering one. |
| Database isolation              | Independent per-project backups                                                                                                                                                                                                       |
| Backup strategy                 | Progress toward 3-2-1                                                                                                                                                                                                                 |
| Optional schedule               | If explicitly enabled, start with daily backups. Frequency is configurable.                                                                                                                                                           |
| Retention                       | Configurable. Start with 7 daily, 4 weekly and 3 monthly recovery points for scheduled backups.                                                                                                                                       |
| Recovery scope                  | Document how to recreate required PostgreSQL roles and grants separately from [single-database dumps](https://www.postgresql.org/docs/current/app-pgdump.html).                                                                       |
| Encryption                      | Required for all backup destinations, including local storage                                                                                                                                                                         |
| Restoration testing             | Test recovery in isolation monthly and before major upgrades                                                                                                                                                                          |
| Object storage backups          | Introduce alongside attachments                                                                                                                                                                                                       |
| Data portability                | JSON, Markdown, CSV and eventually ZIP                                                                                                                                                                                                |
| Point-in-time recovery          | Deferred                                                                                                                                                                                                                              |
| Application backup dependencies | None                                                                                                                                                                                                                                  |

Treat restoration separately from [key rotation](04-configuration.md#otp-secret-rotation). Never
trust a restored fingerprint automatically. Before reopening, independently reconcile effective
keys, maintenance status, counters, registration pairs and authentication state. Invalidate or
reconcile restored sessions, pending verifications, identity changes, recovery codes and delegated
credentials against subsequent revocations and use. Keep access closed until withdrawn or consumed
credentials cannot be reused.

Before production, review [backup settings](deferred-decisions.md#taskimum-deferred-decisions)
against storage capacity and acceptable data loss. Manual backups provide no fixed recovery
interval. A successful daily schedule can still lose up to about a day of changes.

Document how long backups can retain session IPs and security events after deletion from the live
database. Confirm host layout, backup destination, retention and restore procedures before relying
on a Pi deployment. No infrastructure changes are authorized.
