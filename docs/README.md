# Taskimum planning index

Taskimum is an open-source project management application for individuals and small teams.

**M0 Foundation is closed. M0.1–M0.9 are complete.** Retain the
[foundation acceptance checks](planning/09-testing.md#foundation-acceptance-checks) for regression
testing.

## Current topic

**M1.1 — Independent review approved all five database checkpoints.** Keep changes local, unstaged
and uncommitted. Wait for explicit authorization to open the PR. Retain full cancellation coverage
pending hosted CI measurements. Close M1.1 only after hosted checks pass and final PR review is
complete.

1. [Drizzle mutation safeguards](planning/05-coding-conventions.md#drizzle-mutation-safeguards) and
   regression fixtures before mutations.
2. [Nine tables](planning/03-architecture.md#authentication-tables), constraints, indexes and typed
   mappings.
3. [Permission provisioning](planning/04-configuration.md#permission-provisioning) and startup
   verification.
4. [Migration compatibility](planning/10-development-workflow.md#migration-execution) and CI
   corrections.
5. [Cancellation](planning/09-testing.md#database-cancellation-tests), cumulative request budgets
   and [interruption recovery](planning/03-architecture.md#interrupted-authentication).

Use disposable PostgreSQL instances for destructive and interruption tests. Preserve the shared
pool, migration runner, release baseline policy and Foundation checks. Leave authentication routes,
OTP, SMTP, cookies, browser authentication and administration for
[later milestones](planning/12-implementation-plan.md#product-sub-milestones). No new dependencies
or infrastructure. Keep the [verification deferrals](planning/deferred-decisions.md) open through
their respective milestones.

For new pages and significant UI changes, follow the
[Astryx workflow](planning/11-ai-agents.md#astryx-workflow) and consult the
[template references by milestone](planning/07-ui-ux.md#astryx-template-references). Implement
[appearance persistence](planning/07-ui-ux.md#appearance-preferences) at M1.

Use the [workspace toolchain](planning/04-configuration.md#workspace-toolchain). Run
`pnpm install --frozen-lockfile`, `pnpm peers check`, `pnpm audit` and `pnpm check` at the root.
Restore [project skills](development/skills.md) separately. Configure
[branch cleanup](planning/10-development-workflow.md#merged-branch-cleanup) in each clone. Follow
the [hook setup](../CONTRIBUTING.md#git-hooks) and run `pnpm check:hooks`. If VS Code omits
installed versions on Windows,
[verify them with pnpm](../CONTRIBUTING.md#missing-installed-versions-in-vs-code-on-windows).

For local API development, [configure PostgreSQL](development/postgresql.md) and start the Windows
service manually. Run `pnpm env:check` and `pnpm dev:api`. Check
[liveness](http://127.0.0.1:8000/health/live) and [readiness](http://127.0.0.1:8000/health/ready).
Readiness runs `SELECT 1`. Liveness works independently of PostgreSQL.

Run `pnpm test:unit` without servers. For `pnpm test:api` and `pnpm test:e2e`, start PostgreSQL and
configure the [test database](planning/04-configuration.md#test-database-configuration). Install
[browser binaries](https://playwright.dev/docs/browsers) with
`pnpm exec playwright install chromium firefox webkit` after installing or upgrading Playwright. Run
`pnpm test:e2e --project=chromium` for a quick browser check or `pnpm test` for all projects.

For web development, copy `apps/web/.env.example` to `apps/web/.env.local` if missing. Run
`pnpm dev:web` and open [Taskimum locally](http://taskimum.localhost:3000). Verify a production
build with `pnpm build`. See the
[runtime URL requirements](planning/04-configuration.md#environment-validation) before starting a
production server. Follow the [skill schedule](planning/11-ai-agents.md#milestone-skill-workflow)
and [dependency policy](planning/decisions.md#dependency-selection). Verify
[M3 first-use requirements](planning/01-product-vision.md#m3-first-usable-version) before storing
real project data.

The [M5 development guidance](planning/11-ai-agents.md#mcp-development) is defined. Review the
[authorization integration](planning/deferred-decisions.md#open-planning-questions) before M5.

- Follow the
  [handoff and code review rules](planning/11-ai-agents.md#agent-instructions-handoffs-and-code-review)
  and
  [testing and infrastructure skill schedule](planning/11-ai-agents.md#testing-debugging-and-infrastructure).
- Complete [UX reviews](planning/09-testing.md#ux-reviews) for milestones that change user
  workflows.
- Use the [development skill guide](development/skills.md) for manual restore and verification.
  Recheck [Drizzle skill compatibility](planning/11-ai-agents.md#additional-guidance) on upgrades.
- Follow the [security verification workflow](planning/08-security.md#security-verification) and
  [security skill instructions](planning/11-ai-agents.md#security-skills).
- At M1, review authentication security and clear the
  [email skill](planning/11-ai-agents.md#email-skills) before installation.
- Resolve the
  [SMTP delivery and authentication checks](planning/deferred-decisions.md#open-planning-questions)
  before adopting the affected packages.
- Apply the [dependency policy](planning/decisions.md#dependency-selection) with the
  [Hey API release channel exception](planning/02-technology-stack.md#tooling-constraints).
- Decide the [post-release upgrade strategy](planning/deferred-decisions.md#deferred-decisions)
  before important data or release preparation, whichever comes first (DEF-038).

## Planning sequence

| Document                                                          | Scope                                                                  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [01-product-vision.md](planning/01-product-vision.md)             | Vision, target audience, MVP boundaries and non-goals                  |
| [02-technology-stack.md](planning/02-technology-stack.md)         | Technologies, versions, alternatives, compatibility and rationale      |
| [03-architecture.md](planning/03-architecture.md)                 | Application architecture, directory structure and module boundaries    |
| [04-configuration.md](planning/04-configuration.md)               | Exact settings, environment variables and file locations               |
| [05-coding-conventions.md](planning/05-coding-conventions.md)     | Naming, formatting, code organization and implementation preferences   |
| [06-product-requirements.md](planning/06-product-requirements.md) | Functional requirements, business rules and acceptance criteria        |
| [07-ui-ux.md](planning/07-ui-ux.md)                               | Design system, layouts, interactions, accessibility and responsiveness |
| [08-security.md](planning/08-security.md)                         | Authentication, authorization, privacy and security requirements       |
| [09-testing.md](planning/09-testing.md)                           | Strategy, tools, coverage expectations and quality checks              |
| [10-development-workflow.md](planning/10-development-workflow.md) | Git workflow, CI/CD, infrastructure, deployment and contributions      |
| [11-ai-agents.md](planning/11-ai-agents.md)                       | AI tooling, MCP servers, skills and agent workflows                    |
| [12-implementation-plan.md](planning/12-implementation-plan.md)   | Milestones, dependencies, priorities and implementation sequence       |

See the [policy guide](planning/decisions.md), [open decisions](planning/deferred-decisions.md) and
[agent instructions](../AGENTS.md).

## Review checkpoints

- **CI** — Check the first [Renovate PR](planning/deferred-decisions.md#open-planning-questions) and
  its required checks. Measure [CI timings](planning/10-development-workflow.md#main-ci-jobs) across
  representative PRs.
- **Production routing** — Include scaling in the
  [deployment review](planning/deferred-decisions.md#open-planning-questions).

## Documentation conventions

- Write English Markdown with UTF-8 encoding without BOM and LF line endings.
- Use lowercase kebab-case filenames except established names such as `README.md` and `AGENTS.md`.
- Use relative Markdown links and repository-relative paths with forward slashes.
- Cite official documentation for technical claims.
- Use placeholders for secrets. Never record actual credentials.
