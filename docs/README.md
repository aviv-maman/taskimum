# Taskimum

Taskimum is an open-source project management application for individuals and small teams.

## Current topic

[Session and security event privacy verification](planning/09-testing.md#product-coverage) is
approved for local tests and review. Production changes require separate approval. M2.1 planning is
on hold until the
[remaining M1 work](planning/12-implementation-plan.md#before-planning-the-application-shell) is
complete.

## Local development

Run commands from the repository root. Check the
[first-use requirements](planning/01-product-vision.md#m3-first-usable-version) before storing real
project data.

### Setup

1. Use the [workspace toolchain](planning/04-configuration.md#workspace-toolchain). Run
   `pnpm install --frozen-lockfile`, `pnpm peers check` and `pnpm audit`.
2. Configure [Git hooks](../CONTRIBUTING.md#git-hooks) and
   [branch cleanup](planning/10-development-workflow.md#merged-branch-cleanup) in each clone. Run
   `pnpm check:hooks`.
3. Follow the [development database setup](development/postgresql.md#first-setup) for `taskimum`,
   its two roles and private configuration. For a new installation, initialize the
   [authentication keys](planning/04-configuration.md#authentication-configuration) and configure
   the [initial owner](planning/08-security.md#initial-application-owner).
4. Copy `apps/web/.env.example` to `apps/web/.env.local` if missing. Run `pnpm env:check`.

### Run the application

Start PostgreSQL manually on Windows. Run `pnpm dev:api` and `pnpm dev:web` in separate terminals.
Open [Taskimum](http://taskimum.localhost:3000).

Check [API liveness](http://127.0.0.1:8000/health/live) to see whether the server responds.
[API readiness](http://127.0.0.1:8000/health/ready) also checks the database with `SELECT 1`.

### Verify changes

Run `pnpm check` and `pnpm build`. For web UI changes, follow with `pnpm check:astryx`. Run
`pnpm audit` again when dependencies change. Follow the
[local test instructions](planning/09-testing.md#local-test-runs) for each suite.

| Command          | Requirements                                                          |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm test:unit` | No servers required                                                   |
| `pnpm test:api`  | A fresh disposable PostgreSQL 19 instance and Mailpit                 |
| `pnpm test:e2e`  | A separate fresh PostgreSQL 19 instance, Mailpit and browser binaries |

After installing or upgrading Playwright, install the
[browser binaries](https://playwright.dev/docs/browsers) with
`pnpm exec playwright install chromium firefox webkit`. Use `pnpm test:e2e --project=chromium` for a
quick check or `pnpm test:e2e` for all four browser projects.

Before deployment, verify the [runtime URLs](planning/04-configuration.md#environment-validation)
and [network isolation](planning/08-security.md#network-isolation), including client IP handling
through the production reverse proxy.

## Documentation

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
| [12-implementation-plan.md](planning/12-implementation-plan.md)   | Scope, dependencies, priorities and implementation order               |

See the [policy guide](planning/decisions.md) and [open decisions](planning/deferred-decisions.md).
