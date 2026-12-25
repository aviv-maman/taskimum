# Technology stack

## Target versions

Follow the [version selection policy](decisions.md#dependency-selection) at M0.1 and when each
dependency is introduced. Version numbers in upstream references are evidence for specific behavior
only.

| Technology                                                          | Selection and usage                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js                                                             | Latest supported LTS. Keep the [runtime settings](04-configuration.md#workspace-toolchain) and verify compatibility at each upgrade.                                                                                                                                  |
| pnpm                                                                | Use with the [root workspace configuration](04-configuration.md#workspace-toolchain) and [frozen CI installs](10-development-workflow.md#main-ci-jobs).                                                                                                               |
| TypeScript                                                          | One version across the monorepo. Preserve the [compiler settings](04-configuration.md#typescript) during [compatibility checks](12-implementation-plan.md#declaration-checks).                                                                                        |
| Next.js                                                             | Use with [App Router and Turbopack](https://nextjs.org/docs/app/getting-started/installation)                                                                                                                                                                         |
| React / React DOM                                                   | Match versions for both packages                                                                                                                                                                                                                                      |
| `@astryxdesign/core`, `@astryxdesign/theme-neutral`                 | `^0.7.35` in the web app. Resolve both and the CLI together.                                                                                                                                                                                                          |
| `@astryxdesign/cli`                                                 | Web development dependency, `^0.7.35`                                                                                                                                                                                                                                 |
| `@stylexjs/stylex`                                                  | `^0.19.2` in `apps/web/package.json`, within [Astryx core’s peer range](https://registry.npmjs.org/@astryxdesign/core/0.7.35) of `^0.19.0`.                                                                                                                           |
| next-intl                                                           | Use with the [internationalization settings](04-configuration.md#internationalization) and [RTL layout guidance](07-ui-ux.md#styles).                                                                                                                                 |
| Fastify                                                             | API server and Taskimum’s [passwordless authentication](08-security.md#account-lifecycle)                                                                                                                                                                             |
| Zod                                                                 | Validation                                                                                                                                                                                                                                                            |
| `@fastify/type-provider-zod`                                        | Match Fastify, Zod and Swagger peer requirements                                                                                                                                                                                                                      |
| `@fastify/swagger`                                                  | OpenAPI generation                                                                                                                                                                                                                                                    |
| `openapi-types`                                                     | Resolve automatically within the selected provider’s peer range                                                                                                                                                                                                       |
| PostgreSQL                                                          | Develop on [native Windows](10-development-workflow.md#local-environment) and self-host in production. Adopt the [latest stable release](https://www.postgresql.org/support/versioning/) after verification. Require explicit review and approval for major upgrades. |
| [Drizzle ORM](https://orm.drizzle.team/docs/get-started-postgresql) | `drizzle-orm` in `apps/api/package.json` dependencies                                                                                                                                                                                                                 |
| [Drizzle Kit](https://orm.drizzle.team/docs/drizzle-kit-generate)   | `drizzle-kit` in API devDependencies                                                                                                                                                                                                                                  |
| [Postgres.js](https://github.com/porsager/postgres)                 | Provisional `postgres` dependency with built-in TypeScript declarations and [pooling](04-configuration.md#postgresql-pool)                                                                                                                                            |
| Hey API                                                             | [Types-only generator using the `next` release channel](#tooling-constraints)                                                                                                                                                                                         |
| `@playwright/test`                                                  | `^1.66.1` in root, web and API development dependencies. Resolve the [sole MVP test runner](09-testing.md#test-runner-and-methodology) to one version.                                                                                                                |
| `@biomejs/biome`                                                    | Use the [root development dependency and local schema](04-configuration.md#biome-schema). Follow the [Biome conventions](05-coding-conventions.md#biome) and use [markdownlint](10-development-workflow.md#markdown-linting) for Markdown diagnostics.                |

Use native Node TypeScript execution for Fastify, native fetch and generated types. Align Astryx
packages. Let pnpm resolve the openapi-types peer. Use
[Astryx prebuilt CSS](https://github.com/meta/astryx/blob/main/packages/core/README.md) and plain
CSS for application styles. Use Fastify for the independent backend. Validate route data with Zod
through [@fastify/type-provider-zod](https://www.npmjs.com/package/%40fastify/type-provider-zod).
Generate OpenAPI from route schemas with
[@fastify/swagger](https://github.com/fastify/fastify-swagger). Verify runtime integration and
generated types during the [foundation checks](12-implementation-plan.md#declaration-checks).

Use [Lexical](https://github.com/meta/lexical/releases) as the editor candidate. Align all Lexical
package versions, use Astryx for the editor UI and
[`@lexical/markdown`](https://lexical.dev/docs/packages/lexical-markdown) for document import and
export.

Use the [official TypeScript MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk).
Follow the [M5 package and access rules](11-ai-agents.md#runtime-mcp-integration).

Use [`lucide-react`](https://lucide.dev/guide/packages/lucide-react) as a dependency in
`apps/web/package.json` from M0.3. Import individual icons by name. Follow the
[icon selection and rendering rules](07-ui-ux.md#icons).

Use native JavaScript for [dates and timestamps](03-architecture.md#dates-and-timestamps) and
[next-intl with native Intl](04-configuration.md#internationalization) for formatting. Add a date
library only for a demonstrated need.

At M7, install `@atlaskit/pragmatic-drag-and-drop` for [Kanban](07-ui-ux.md#kanban). Use the
[element adapter](https://atlassian.design/components/pragmatic-drag-and-drop/core-package/).

## Supporting dependencies by milestone

| Milestone | Packages                                                                             | Purpose and constraints                                                    |
| --------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| M0.2      | `@types/node`                                                                        | Node.js declarations matching the runtime major.                           |
| M0.3      | [`@types/react` and `@types/react-dom`](https://react.dev/learn/typescript)          | React and browser renderer declarations.                                   |
| M0.4      | [`@fastify/rate-limit`](https://github.com/fastify/fastify-rate-limit#compatibility) | Check the plugin compatibility table against the selected Fastify release. |
| M3        | [`@lexical/react`](https://lexical.dev/docs/getting-started/react)                   | React editor integration.                                                  |

Keep the MVP dependency set small. Use native HTML and React forms, native `fetch`, the built-in
Fastify Pino logger, Zod for environment validation, Astryx with plain CSS and Playwright Test.

### Authentication dependencies

At first use, recheck the newest eligible stable releases under the
[dependency policy](decisions.md#dependency-selection). Limit authentication additions to these
runtime dependencies.

| Candidate                                                                   | Scope                                                                                                                                                                              |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`cookie`](https://github.com/jshttp/cookie) `^2.0.2`                       | Declare directly in the API at first import for [session cookies](08-security.md#session-cookies).                                                                                 |
| [`nodemailer`](https://github.com/nodemailer/nodemailer/releases) `^11.2.0` | API dependency for [SMTP](04-configuration.md#email-configuration). Repeat [delivery checks](deferred-decisions.md#open-planning-questions) on upgrades. Use bundled declarations. |

Before installing `cookie`, repeat the stable release, license, compatibility and advisory checks.
Keep [strict 480-minute release age enforcement](04-configuration.md#workspace-toolchain) even for a
transitive lockfile entry. After dependency changes run a frozen installation, peer checks, audit
and TypeScript verification. M1.3 adds no authentication framework, cryptographic package,
persistent cache or workflow dependency.

Keep [Nodemailer's own types](https://nodemailer.com/) without `@types/nodemailer`. Version `11.2.0`
is MIT-0 licensed, requires Node.js 20 or later and has no runtime or peer dependencies.

Use Node.js `crypto`, existing Zod, Drizzle and Postgres.js, PostgreSQL
[authentication limits](08-security.md#otp-rate-limits), the existing general API limiter and
[origin validation](08-security.md#csrf-protection).

## Development tools

- Use [markdownlint-cli2](10-development-workflow.md#markdown-linting) and
  [CSpell](10-development-workflow.md#spell-checking) for Markdown and spelling checks.
- Use [Mailpit](10-development-workflow.md#local-environment) for local email testing,
  [GitHub Actions](10-development-workflow.md#ci) for CI and
  [Mend Renovate Community Cloud](10-development-workflow.md#dependency-updates) for dependency
  updates while free.
- Use [native Git hooks](10-development-workflow.md#local-hooks-and-editor). Recommend
  [VS Code](10-development-workflow.md#vs-code-integration).
- Verify exact versions, maintenance status and compatibility under the
  [dependency selection policy](decisions.md#dependency-selection) before installation.

## Background processing

Send [authentication emails](04-configuration.md#email-configuration) directly and asynchronously in
the API process. Use [scheduled cleanup](08-security.md#scheduled-cleanup) for eligible verification
records. Apply task status changes immediately and record activity in the same database transaction.
Calculate overdue status dynamically. Keep backups in
[infrastructure](10-development-workflow.md#hosting-and-recovery-direction). Defer reminders,
general product notifications and large background imports and exports.

## Tooling constraints

- Use pnpm and Zod for package management and validation respectively. Validate contracts, forms,
  environment and MCP inputs.
- Select compatible stable versions of Drizzle ORM, Drizzle Kit and Postgres.js together under the
  [dependency policy](decisions.md#dependency-selection).
- Generate OpenAPI 3.1 offline using
  [`@fastify/swagger`](https://github.com/fastify/fastify-swagger) `^9.10.0` in API development
  dependencies. Register it before routes only in the generator.
- Use `@hey-api/openapi-ts` `^0.0.0-next-20260930190945` in web development dependencies for
  [TypeScript compatibility](https://github.com/hey-api/hey-api/issues/4235). Recheck the `next`
  channel exception against stable releases on upgrades. Verify the lockfile and
  [contract checks](09-testing.md#foundation-acceptance-checks).
- Use only the
  [`@hey-api/typescript` plugin](https://heyapi.dev/docs/openapi/typescript/plugins/typescript) to
  generate types. Use native `fetch`. Exclude runtime clients and
  [SDK templates](https://github.com/advisories/GHSA-hhx9-57xq-r5rw) from output. Follow the
  [parser override policy](04-configuration.md#workspace-toolchain).

## Release references

[Node.js](https://nodejs.org/en/about/previous-releases) and
[PostgreSQL](https://www.postgresql.org/docs/release/). These indexes do not establish compatibility
of the exact package set.
