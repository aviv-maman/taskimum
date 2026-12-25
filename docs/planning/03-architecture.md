# Architecture

One pnpm monorepo, a Next.js backend for frontend and a Fastify modular monolith. No direct imports
between applications. Share contracts via OpenAPI. Add shared packages only for real reuse. Follow
the documented layout even if existing code needs refactoring. Obtain approval before material
deviations.

## Application boundaries

- Next.js renders the UI and handles browser requests. Keep form validation for immediate feedback.
  Do not duplicate Fastify business rules.
- Fastify owns the REST API, MCP integration, authentication through Better Auth and authorization.
  REST and MCP call the same business services.
- Only Fastify accesses PostgreSQL at runtime. Services enforce business rules and PostgreSQL
  enforces data constraints.

## Planned layout

These paths describe future implementation. Create files only when needed.

```text
taskimum/
├── .agents/
│   └── skills/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug-report.yml
│   │   ├── config.yml
│   │   └── feature-request.yml
│   ├── pull_request_template.md
│   ├── renovate.jsonc
│   └── workflows/
│       ├── ci.yml
│       └── compatibility.yml
├── .githooks/
├── apps/
│   ├── api/
│   └── web/
├── docs/
│   ├── planning/
│   └── development/
│       └── skills.md
├── scripts/
│   └── check-env.mts
├── .gitignore
├── AGENTS.md
├── biome.json
├── cspell.config.jsonc
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── package.json
├── playwright.config.ts
├── playwright.e2e.config.ts
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
├── README.md
├── SECURITY.md
├── skills-lock.json
├── tsconfig.base.json
├── tsconfig.json
└── tsconfig.playwright.json
```

### Frontend

```text
apps/web/
├── public/
├── src/
│   ├── app/
│   ├── components/
│   ├── features/
│   ├── i18n/
│   ├── instrumentation.ts
│   ├── lib/
│   │   ├── api/
│   │   │   ├── generated/
│   │   │   ├── client.ts
│   │   │   ├── errors.ts
│   │   │   └── readiness.ts
│   │   └── config/
│   │       ├── env.ts
│   │       └── schema.mts
│   ├── messages/
│   │   └── en.json
│   └── styles/
├── tests/
│   ├── e2e/
│   └── fixtures/
├── .env.example
├── next.config.ts
├── openapi.mts
├── package.json
└── tsconfig.json
```

Colocate route-specific code in app, reusable features in features and general components in
components. Default to Server Components. Keep interactive boundaries small.

| Area                    | Plan                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend communication   | Next.js BFF                                                                                                                                       |
| Initial data fetching   | [Server Components call Fastify directly](https://nextjs.org/docs/app/guides/backend-for-frontend), without an intermediate Next.js Route Handler |
| Interactive reads       | Route Handlers where justified                                                                                                                    |
| Mutations               | Server Actions call Fastify                                                                                                                       |
| HTTP client             | Native fetch                                                                                                                                      |
| Private data caching    | [Dynamic rendering and no-store fetches](04-configuration.md#caching)                                                                             |
| Request deduplication   | React `cache()` within a single server request                                                                                                    |
| Optimistic updates      | React `useOptimistic()`                                                                                                                           |
| Revalidation            | Native Next.js APIs                                                                                                                               |
| Local state             | React `useState` for simple state and `useReducer` for complex transitions                                                                        |
| Shared UI state         | Closest common parent first, React Context when needed                                                                                            |
| Navigation state        | URL                                                                                                                                               |
| Persistent preferences  | PostgreSQL for [saved project views](#view-preferences). Cookies, browser storage or PostgreSQL for other preferences.                            |
| External changes        | Manual refresh initially. Review automatic refresh and client caching at M5 and M7.                                                               |
| Server-only import rule | Mark private API and environment modules with [`server-only`](04-configuration.md#web-variables-from-planning).                                   |

### Backend

```text
apps/api/
├── src/
│   ├── config/
│   ├── db/
│   │   ├── migrations/
│   │   ├── schema/
│   │   ├── seeds/
│   │   └── client.ts
│   ├── modules/
│   ├── plugins/
│   ├── app.ts
│   ├── openapi.ts
│   └── server.ts
├── tests/
│   ├── fixtures/
│   └── integration/
├── .env.example
├── .env.migration.example
├── .env.test.example
├── .env.test.migration.example
├── drizzle.config.ts
├── openapi.json
├── package.json
└── tsconfig.json
```

#### Backend startup and shutdown

Separate application construction from listening so startup and shutdown can be tested
independently. All paths below are relative to `apps/api/src/`.

1. In `config/env.ts`, load and validate configuration. Defer `INITIAL_OWNER_EMAIL` validation to
   step 4. Initialize logging.
2. In `app.ts`, construct Fastify and register infrastructure plugins.
3. Use `db/client.ts` to initialize the database pool and verify connectivity.
4. Initialize business services, complete
   [initial owner setup](08-security.md#initial-application-owner), initialize or load the saved
   [registration mode](08-security.md#registration) and register routes.
5. In `server.ts`, start listening only after initialization succeeds.

If a required dependency fails, stop startup with a clear, sanitized error. Never run migrations
automatically at startup.

In `server.ts`, handle `SIGINT` and `SIGTERM` with one shutdown routine. Call `fastify.close()` only
once, even after repeated signals. Reject new requests and let active requests finish. During
shutdown, [close idle connections](https://nodejs.org/api/http.html#servercloseidleconnections) once
both the request body and response have finished, in either order. If the response finishes first,
check for shutdown when the request ends. Use Fastify’s
[onClose hook](https://fastify.dev/docs/latest/Reference/Hooks/#onclose) to close the
[database pool](04-configuration.md#postgresql-pool). Release remaining resources before exiting.

#### Backend modules

Organize modules by business feature. Create only the files each feature needs.

Create each directory under `apps/api/src/modules/` when its
[milestone](12-implementation-plan.md#product-milestones) first needs it. Do not create empty
placeholders.

| Directory       | Responsibility                                                                     |
| --------------- | ---------------------------------------------------------------------------------- |
| `auth/`         | Better Auth integration, authentication and sessions                               |
| `users/`        | User profiles and preferences                                                      |
| `workspaces/`   | Workspace settings, ownership and membership records                               |
| `projects/`     | Project lifecycle and settings                                                     |
| `tasks/`        | Tasks, subtasks, relationships, links and status                                   |
| `labels/`       | Label management                                                                   |
| `comments/`     | Task comments                                                                      |
| `activity/`     | Activity history                                                                   |
| `repositories/` | [External repository references](06-product-requirements.md#repository-references) |
| `ideas/`        | Idea management                                                                    |
| `milestones/`   | Milestones and progress                                                            |
| `documents/`    | Documents and Markdown import and export                                           |
| `mcp/`          | Agent connections, delegated permissions and tool integration                      |

#### Module files

The `*.repository.ts` suffix identifies database access files within any module.

```text
modules/
└── tasks/
    ├── tasks.routes.ts
    ├── tasks.schemas.ts
    ├── tasks.service.ts
    ├── tasks.repository.ts
    └── index.ts
```

| File                  | Responsibility                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------- |
| `tasks.routes.ts`     | Handle HTTP requests and responses. Delegate operations to the service.                                  |
| `tasks.schemas.ts`    | Define Zod validation and API schemas.                                                                   |
| `tasks.service.ts`    | Apply business rules, check authorization and manage transactions. Keep HTTP details out of the service. |
| `tasks.repository.ts` | Run database queries without deciding business rules. Avoid generic base repositories.                   |
| `index.ts`            | Define the [public module interface](#cross-module-communication).                                       |

| Area                     | Plan                |
| ------------------------ | ------------------- |
| Architecture enforcement | Biome first         |
| Background processing    | pg-boss when needed |
| Event bus                | None initially      |

#### Dependency injection

At application startup, use factory functions to create stateless business services. Pass
dependencies explicitly as function parameters. Use native Fastify plugins and decorators for
infrastructure, including the [shared PostgreSQL pool](04-configuration.md#postgresql-pool). Avoid
mutable global state and omit a dependency injection framework.

Pass the server-derived actor and permission context to each operation. Pass the
[transaction](#shared-transactions) explicitly when needed. Never retain request-specific values on
shared services.

#### Cross-module communication

Call functions explicitly exported by the other module through `index.ts`. Never import its private
files, call its repository directly or use HTTP between backend modules. Keep dependencies free of
cycles.

#### Shared transactions

The business service initiating a mutation explicitly opens a transaction when related database
changes must succeed together. Pass the transaction as a function parameter across module
boundaries. Use the [same database connection](https://orm.drizzle.team/docs/transactions)
throughout. Roll back the entire transaction if any database operation fails.

Use Drizzle transactions. Avoid nested transactions and custom transaction frameworks initially. Do
not start a transaction automatically for every HTTP request. Keep external API calls and email
delivery outside transactions whenever possible.

For example, validate project access and labels through their modules. Save the task, label and
repository associations, and activity entry in one transaction.

#### Transaction retries

For application transactions that are safe to repeat, retry
[serialization failures (`40001`) and deadlocks (`40P01`)](https://www.postgresql.org/docs/current/mvcc-serialization-failure-handling.html).
Restart the entire transaction, including the decisions that determine its queries.

Allow at most three attempts including the first. Use base delays of 50 ms before the second attempt
and 100 ms before the third, with random jitter. Keep these limits provisional pending concurrency
tests. [Log retries](10-development-workflow.md#logging) without sensitive data. Use no additional
retry library initially.

Do not retry unique constraint violations or query timeouts by default. Never automatically retry
invalid input, denied permissions or connection loss with an unknown commit outcome. Never replay
email delivery or external API calls as part of a transaction retry.

#### Duplicate submissions

Make repeated operations harmless where practical. Use PostgreSQL uniqueness constraints for genuine
invariants such as task and label pairs. Do not automatically resend a task creation request after a
failure or lost response. A [transaction retry](#transaction-retries) after a confirmed rollback is
separate from replaying a request that may already have succeeded.

Start without an additional dependency or dedicated idempotency keys. Revisit keys at M5.

#### Concurrent edits

Apply the same rules to web and MCP writes. Send only changed fields and preserve concurrent changes
to unrelated fields. For ordinary editable fields where conflicts matter, compare the original field
value with the stored value atomically when writing. Avoid a version column per ordinary field.
Never silently overwrite a conflicting edit.

Use optimistic concurrency for rich text. Track an integer version for each independently editable
rich-text value. Check the expected version and increment it atomically on a successful change.
Changing another field, such as a task priority or an idea title, must leave the description version
unchanged. Never hold database locks while someone edits.

Reject stale conflicting writes. Return
[HTTP 409 Conflict](https://www.rfc-editor.org/rfc/rfc9110.html#name-409-conflict) through REST and
report conflicts to MCP callers for resolution.

For permanent deletion, recheck permissions, the confirmed record version and relevant counts in the
deletion transaction. Require renewed confirmation for stale details. Keep the dedicated comment
version and the existing rules for automatic removal of dependent records.

Use explicit nonnegative integer `version` counters on `projects`, `labels` and `repositories` for
deletion confirmation. Check the version and displayed counts together. A project restore and
subsequent archive must invalidate the previous confirmation even when the counts match.

#### Health and readiness

Keep both Fastify endpoints internal, unauthenticated and outside the API version prefix. Do not
expose them through public routes. Use no additional dependency.

- `GET /health/live` checks whether Fastify responds, independently of PostgreSQL.
- `GET /health/ready` checks whether Fastify can serve requests, including a lightweight PostgreSQL
  `SELECT 1`.

Return HTTP `200` with `{"status":"ok"}` when healthy and HTTP `503` when unavailable. Disable
response caching. Never expose internal error details. Skip successful probe logs and log failures
with sensitive information removed.

#### Build identification

Serve `GET /version` only on private Fastify infrastructure. Restrict network access to trusted
systems. Do not publish the backend port or forward this route through Next.js or a public reverse
proxy. Follow
[OWASP management endpoint guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html#management-endpoints).

Return only `version` (SemVer from the root `package.json`) and `commit` (first 12 characters of
[`GIT_COMMIT_SHA`](04-configuration.md#api-variables-from-planning), or `null` when unavailable).
Log both at startup. Keep build metadata out of health responses and public response headers. Omit
build timestamps, dependency versions, branch names, author details, email addresses, hostnames and
file paths.

### File locations

| Item                                 | Location                                                  |
| ------------------------------------ | --------------------------------------------------------- |
| OpenAPI specification                | `apps/api/openapi.json`                                   |
| Hey API generated types              | `apps/web/src/lib/api/generated/`                         |
| Drizzle schema and inferred types    | `apps/api/src/db/schema/`                                 |
| Database migrations                  | `apps/api/src/db/migrations/`                             |
| Playwright configuration             | Repository root                                           |
| Small unit and React component tests | Colocated with the code being tested                      |
| Shared fixtures                      | `apps/api/tests/fixtures/` and `apps/web/tests/fixtures/` |
| Backend integration tests            | `apps/api/tests/integration/`                             |
| Browser E2E tests                    | `apps/web/tests/e2e/`                                     |
| Environment examples                 | Separate `.env.example` per application                   |
| ADRs                                 | `docs/architecture/decisions/`, when needed               |
| Package names                        | `@taskimum/web` and `@taskimum/api`                       |

## REST and data

Use plural resources under `/api/v1`, UUIDv7 identifiers and camelCase JSON.

Follow the [date and timestamp rules](#dates-and-timestamps) for API values.

### Validation and error handling

- Specify validation for every field, including optional and system-generated fields. For each
  field, define applicable type, required or nullable status, empty-value handling, format, length
  or range and units, normalization, allowed values, uniqueness, relationships and who may set or
  change it. Document rules with the field or reference a shared convention. Flag unresolved rules
  during each table or feature review. Reuse validation rules through shared contracts where
  practical. Enforce all rules on the backend.
- Validate forms in the frontend for immediate feedback. Independently validate request bodies, path
  parameters and query parameters in Fastify using Zod. Reject unexpected body fields with
  [z.strictObject()](https://zod.dev/api#zstrictobject).
- Reject unexpected query parameters. Avoid global type conversion. Accept only the exact strings
  `true` and `false` for [boolean query parameters](https://zod.dev/api#stringbools). Convert
  numeric query parameters explicitly and enforce each field's limits.
- Check permissions and database-dependent business rules in services after schema validation.
  Enforce integrity constraints in PostgreSQL.
- Require
  [response schemas](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) for
  application endpoints. Document error responses in OpenAPI.

Use a central Fastify handler to return
[RFC 9457 Problem Details](https://www.rfc-editor.org/rfc/rfc9457.html) as
`application/problem+json`. Include `type`, `title`, `status`, a stable `code` and the
server-generated `requestId` used in logs. For validation failures, include an `errors` array with
`field` and `code` entries. Translate codes through next-intl. Never expose database errors, SQL or
stack traces.

| HTTP status | Use                                                 |
| ----------- | --------------------------------------------------- |
| 400         | Invalid request or field value                      |
| 401         | Missing or expired authentication                   |
| 403         | Permission denied                                   |
| 404         | Resource missing or its existence must be concealed |
| 409         | Conflict, such as a duplicate project key           |
| 413         | Request exceeds the size limit                      |
| 429         | Rate limit exceeded                                 |
| 500         | Unexpected application failure                      |
| 503         | Temporary service or dependency unavailability      |

### Task search

Implement [task search](06-product-requirements.md#task-search) in PostgreSQL without an external
search service or additional dependencies. Scope the query to the authorized project. Bind search
input as a parameter. For title substrings, escape the escape character, `%` and `_` before adding
the surrounding wildcards for
[`ILIKE`](https://www.postgresql.org/docs/current/functions-matching.html). Compare complete
identifiers case-insensitively without wildcards.

### Pagination and storage

| Area                            | Plan                                 |
| ------------------------------- | ------------------------------------ |
| Initial pagination              | Offset-based                         |
| Cursor pagination               | Introduce where justified            |
| Default page size               | 50                                   |
| Maximum page size               | 100                                  |
| Total result count              | Include total in paginated responses |
| Filtering                       | Standard query parameters            |
| Multiple filter values          | Repeated parameters                  |
| Sorting                         | `sortBy` and `sortOrder`             |
| Deterministic ordering          | Required                             |
| Initial search                  | PostgreSQL `ILIKE`                   |
| Advanced search                 | Native PostgreSQL capabilities       |
| Filters, sorting and pagination | URL search parameters                |
| REST and MCP query logic        | Shared                               |
| Additional dependencies         | None                                 |

Example query `GET /api/v1/projects/{projectId}/tasks?status=todo&status=in_progress&priority=high`.
Break sorting ties deterministically.

```json
{ "items": [], "total": 125, "limit": 50, "offset": 0 }
```

Use one schema initially. Define tables in TypeScript and infer types from the Drizzle schema.
Follow the [database workflow](10-development-workflow.md#database-workflow) for local development
and release preparation. Include Better Auth tables in the same migration history. Never edit
applied migrations or auto-migrate a real database on startup. Use native types, JSONB for
[Lexical editor state](https://lexical.dev/docs/concepts/editor-state) instead of raw HTML,
composite keys where appropriate and indexes based on actual queries. Prefer PostgreSQL enums for
fixed values only after successful type inference. Revisit lookup tables if values become
customizable.

| Area                    | Plan                                                        |
| ----------------------- | ----------------------------------------------------------- |
| Transactions            | [Service-owned shared transactions](#shared-transactions)   |
| Default isolation       | Read Committed                                              |
| Data integrity          | PostgreSQL constraints                                      |
| Task numbering          | [Atomic per-project counter](#project-counters)             |
| Resource updates        | [Partial updates and conflict detection](#concurrent-edits) |
| Manual ordering         | Deferred, evaluate spaced integers when needed              |
| Duplicate operations    | [Submission safeguards](#duplicate-submissions)             |
| Database locking        | Native PostgreSQL mechanisms                                |
| Transaction retries     | [Retry rules and limits](#transaction-retries)              |
| Concurrency testing     | Real PostgreSQL integration tests                           |
| Additional dependencies | None initially                                              |

### Drizzle schema organization

Group related tables and enums by feature in `apps/api/src/db/schema/`. These
[TypeScript files](https://orm.drizzle.team/docs/sql-schema-declaration) share one PostgreSQL
schema.

For example, `auth.ts` groups the four [authentication tables](#authentication-tables), including
the shared `users` table. Keep task definitions and closely related tables in `tasks.ts`. Follow the
feature names used by the [backend modules](#backend-modules).

### Authentication tables

Provisionally set Better Auth’s `advanced.database.generateId` to `"uuid"`. Define
`id UUID PRIMARY KEY DEFAULT uuidv7()` explicitly in PostgreSQL migrations for all four core tables.
The database default determines the UUID version when the adapter leaves generation to PostgreSQL.

Use [Better Auth model names](https://better-auth.com/docs/concepts/database) to map the core models
to PostgreSQL. Share `users` as the identity table across authentication and Taskimum. Do not
duplicate user identities in a separate application table.

| Model          | PostgreSQL table | Purpose                          |
| -------------- | ---------------- | -------------------------------- |
| `user`         | `users`          | Shared user identities           |
| `session`      | `sessions`       | Authentication sessions          |
| `account`      | `accounts`       | Authentication provider accounts |
| `verification` | `verifications`  | Verification records             |

#### Users

Map [Better Auth user fields](https://better-auth.com/docs/concepts/database) to `users`. Use one
[display name](07-ui-ux.md#display-name) without requiring separate first and last names. Follow the
[timestamp conventions](05-coding-conventions.md#postgresql).

| Better Auth field       | Column                    | PostgreSQL definition                                                                  |
| ----------------------- | ------------------------- | -------------------------------------------------------------------------------------- |
| `id`                    | `id`                      | `UUID PRIMARY KEY DEFAULT uuidv7()`                                                    |
| `name`                  | `name`                    | `TEXT NOT NULL`                                                                        |
| `email`                 | `email`                   | `TEXT NOT NULL UNIQUE CHECK (email = lower(email)) CHECK (octet_length(email) <= 254)` |
| `emailVerified`         | `email_verified`          | `BOOLEAN NOT NULL DEFAULT false`                                                       |
| `image`                 | `avatar_url`              | `TEXT DEFAULT NULL`                                                                    |
| `createdAt`             | `created_at`              | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                                   |
| `updatedAt`             | `updated_at`              | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                                   |
| `onboardingCompletedAt` | `onboarding_completed_at` | `TIMESTAMPTZ DEFAULT NULL`                                                             |
| `lastLoginAt`           | `last_login_at`           | `TIMESTAMPTZ DEFAULT NULL`                                                             |

Keep `avatar_url` null for [MVP avatars](07-ui-ux.md#avatars). Reject user-supplied avatar URLs on
the server, including through Better Auth.

A null `onboarding_completed_at` means onboarding is incomplete. Only the backend may mark
completion. Set `onboarding_completed_at` to PostgreSQL `now()` only while it is null, independently
of the display name. Never overwrite or clear it. No index initially.

Only the backend sets `last_login_at`. It starts null and has no index initially. Each successful
sign-in updates both `users.last_login_at` and `users.updated_at`. Profile and email changes update
only `updated_at` of these two timestamps. Failed sign-ins, session refreshes and ordinary requests
leave both unchanged.

#### Sessions

Use these provisional [Better Auth mappings](https://better-auth.com/docs/concepts/database) for
`sessions`. A user may have multiple sessions. Better Auth manages expiration. Follow the
[session token safeguards](08-security.md#session-token-storage) and
[timestamp conventions](05-coding-conventions.md#postgresql). Follow the
[client IP rules](08-security.md#client-ip-handling).

| Better Auth field | Column       | PostgreSQL definition                                                          |
| ----------------- | ------------ | ------------------------------------------------------------------------------ |
| `id`              | `id`         | `UUID PRIMARY KEY DEFAULT uuidv7()`                                            |
| `userId`          | `user_id`    | `UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`                         |
| `token`           | `token`      | `TEXT NOT NULL UNIQUE`                                                         |
| `expiresAt`       | `expires_at` | `TIMESTAMPTZ NOT NULL`                                                         |
| `ipAddress`       | `ip_address` | Full sign-in IP when available. See [IP address columns](#ip-address-columns). |
| `userAgent`       | `user_agent` | Provisional `TEXT NULL` for compatibility only. Always keep null.              |
| `createdAt`       | `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                           |
| `updatedAt`       | `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                           |

Add two [standard B-tree indexes](05-coding-conventions.md#postgresql) on `sessions`.

| Index                     | Column       | Purpose                           |
| ------------------------- | ------------ | --------------------------------- |
| `sessions_user_id_idx`    | `user_id`    | List and revoke a user's sessions |
| `sessions_expires_at_idx` | `expires_at` | Find expired sessions for cleanup |

Rely on [automatic indexes](https://www.postgresql.org/docs/current/indexes-unique.html) for the
`id` primary key and unique `token`. Add no other indexes initially. Revisit composite indexes if
measured query performance warrants them.

#### IP address columns

Provisionally use `ip_address INET DEFAULT NULL` without an index in both `sessions` and
`security_events`. Only the server supplies
[trusted client addresses](08-security.md#client-ip-handling). Convert missing and empty values to
null. Never store malformed addresses or network ranges. Enforce individual hosts in PostgreSQL
because
[INET also accepts subnets](https://www.postgresql.org/docs/current/datatype-net-types.html).
Require a [mask length](https://www.postgresql.org/docs/current/functions-net.html) of 32 for IPv4
or 128 for IPv6.

#### Device labels

For the MVP, use built-in server-side string matching without a parser dependency. Store only
allowlisted labels in `sessions` and `security_events`, subject to adapter verification.

| Column           | PostgreSQL definition |
| ---------------- | --------------------- |
| `browser_family` | `TEXT DEFAULT NULL`   |
| `os_family`      | `TEXT DEFAULT NULL`   |

Match browser and OS independently. Check `Edg/` (Edge), `Firefox/` (Firefox), `Chrome/` (Chrome)
and `Safari/` (Safari) in that order because
[browser identifiers overlap](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Browser_detection_using_the_user_agent).
Check `Windows NT` (Windows), `Android` (Android), `iPhone` (iOS), `Macintosh` (macOS) and `Linux`
(Linux) in that order. Only the server sets these
[device labels](08-security.md#user-agent-privacy). Trim each value and require 1–64 characters when
present. Store unknown values as null. No indexes initially. Format localized descriptions in the
frontend.

#### Accounts

Provisionally map the [Better Auth account model](https://better-auth.com/docs/concepts/database) to
`accounts`. Each row links a provider identity to a Taskimum user. Target omission of
`accounts.password`. Only if [M1 compatibility tests](09-testing.md#product-coverage) demonstrate
that Better Auth requires the column, use `password TEXT DEFAULT NULL CHECK (password IS NULL)`.
[Password authentication stays disabled](08-security.md#account-lifecycle). Keep the six OAuth
token, expiry and scope columns nullable provisionally for compatibility. Follow the
[provider token policy](08-security.md#oauth-token-storage).

| Better Auth field       | Column                     | PostgreSQL definition                                  |
| ----------------------- | -------------------------- | ------------------------------------------------------ |
| `id`                    | `id`                       | `UUID PRIMARY KEY DEFAULT uuidv7()`                    |
| `userId`                | `user_id`                  | `UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` |
| `accountId`             | `account_id`               | `TEXT NOT NULL`                                        |
| `providerId`            | `provider_id`              | `TEXT NOT NULL`                                        |
| `accessToken`           | `access_token`             | `TEXT NULL`                                            |
| `refreshToken`          | `refresh_token`            | `TEXT NULL`                                            |
| `accessTokenExpiresAt`  | `access_token_expires_at`  | `TIMESTAMPTZ NULL`                                     |
| `refreshTokenExpiresAt` | `refresh_token_expires_at` | `TIMESTAMPTZ NULL`                                     |
| `scope`                 | `scope`                    | `TEXT NULL`                                            |
| `idToken`               | `id_token`                 | `TEXT NULL`                                            |
| `createdAt`             | `created_at`               | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |
| `updatedAt`             | `updated_at`               | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |

Reject empty and whitespace-only `provider_id` and `account_id` values in PostgreSQL. Only the
backend may set these identifiers. Match `provider_id` exactly to the configured provider. Preserve
the stable `account_id` from the verified provider response, including case. For GitHub, use the
[durable user ID](https://docs.github.com/en/rest/users/users#get-a-user-using-their-id) because
usernames can change. Validate format and length against each provider’s requirements without
imposing a shared maximum.

Only the backend and authentication library may populate the six nullable OAuth fields. Reject empty
`access_token`, `refresh_token` and `id_token` values. Preserve token contents exactly and apply
documented provider limits without assuming a
[universal token length](https://www.rfc-editor.org/rfc/rfc6749.html#section-5.1). For both expiry
fields, accept valid timestamps including past dates and store null when the provider supplies no
expiration. Validate `scope` against the provider’s format and permissions.

Enforce both provider account constraints in PostgreSQL.

- `UNIQUE (provider_id, account_id)` prevents linking the same provider identity to multiple users.
- `UNIQUE (user_id, provider_id)` limits each user to one sign-in account per provider for the MVP.

Use only the three indexes PostgreSQL creates for the primary key and both unique constraints. The
[multicolumn index](https://www.postgresql.org/docs/current/indexes-multicolumn.html) starting with
`user_id` supports lookup by user alone. Reassess additional indexes using measured query
performance.

#### Verifications

Provisionally map
[Better Auth verification records](https://better-auth.com/docs/concepts/database#verification) to
`verifications` using the [PostgreSQL conventions](05-coding-conventions.md#postgresql).
Verification can precede account creation, so omit `user_id`.

| Better Auth field | Column       | PostgreSQL definition                |
| ----------------- | ------------ | ------------------------------------ |
| `id`              | `id`         | `UUID PRIMARY KEY DEFAULT uuidv7()`  |
| `identifier`      | `identifier` | `TEXT NOT NULL`                      |
| `value`           | `value`      | `TEXT NOT NULL`                      |
| `expiresAt`       | `expires_at` | `TIMESTAMPTZ NOT NULL`               |
| `createdAt`       | `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |
| `updatedAt`       | `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

Reject empty and whitespace-only `identifier` and `value` fields. Keep both as `TEXT` without
arbitrary length caps. Set maxima only where the supported formats establish reliable bounds.
Validate incoming requests and enforce size limits independently of stored lengths. Require a valid
expiration timestamp and follow the
[verification safeguards](08-security.md#verification-identifiers).

Keep `identifier` non-unique.
[Better Auth](https://github.com/better-auth/better-auth/blob/v1.7.31/packages/better-auth/src/db/internal-adapter.ts#L1405-L1429)
selects the newest matching record. Add two non-unique B-tree indexes alongside the primary key.

| Index                                     | Columns                         | Purpose                          |
| ----------------------------------------- | ------------------------------- | -------------------------------- |
| `verifications_identifier_created_at_idx` | `(identifier, created_at DESC)` | Find the newest matching record  |
| `verifications_expires_at_idx`            | `(expires_at)`                  | Find expired records for cleanup |

### Security events

Use a separate PostgreSQL `security_events` table with the following provisional schema. Validate
each event in the backend and enforce essential constraints in PostgreSQL. Let PostgreSQL generate
`id` and `created_at`. Restrict `event_type` and `outcome` to the
[approved values](08-security.md#security-event-types-and-outcomes). Use allowed values without
separate length limits for fixed lists. Insert each event once. Never update its contents or add an
`updated_at` column. Preserve records on session deletion and remove them through
[retention cleanup](08-security.md#security-events).

| Column           | PostgreSQL definition                | Purpose                                                        |
| ---------------- | ------------------------------------ | -------------------------------------------------------------- |
| `id`             | `UUID PRIMARY KEY DEFAULT uuidv7()`  | Event identifier                                               |
| `user_id`        | `UUID DEFAULT NULL`                  | Verified user ID when available. No foreign key.               |
| `event_type`     | `TEXT NOT NULL`                      | Action recorded                                                |
| `outcome`        | `TEXT NOT NULL`                      | Result of the action                                           |
| `ip_address`     | `INET DEFAULT NULL`                  | [Trusted client address](#ip-address-columns)                  |
| `browser_family` | `TEXT DEFAULT NULL`                  | [Browser family](#device-labels)                               |
| `os_family`      | `TEXT DEFAULT NULL`                  | [Operating system family](#device-labels)                      |
| `request_id`     | `UUID NULL`                          | Server-generated request UUID when available, otherwise `NULL` |
| `metadata`       | `JSONB NULL`                         | Validated event-specific details                               |
| `created_at`     | `TIMESTAMPTZ NOT NULL DEFAULT now()` | Event timestamp                                                |

Omit the foreign key on `security_events.user_id` so permanent account deletion preserves the
original ID and event until its existing retention deadline. For a successful
`registration_mode_change`, require a metadata object containing exactly `previousMode` and
`newMode`. Both must be valid [registration modes](08-security.md#registration) and match the actual
change. Require SQL `NULL` for every other event, including failed or blocked changes.

In addition to the primary key, index `(user_id, created_at DESC)` for recent activity by user and
`(created_at)` for retention cleanup. Defer indexes on `event_type`, `outcome`, `ip_address` and
`request_id` until measured query performance justifies their storage and write costs.

### Application settings

Keep exactly one `application_settings` row per initialized installation. Apply the
[PostgreSQL timestamp conventions](05-coding-conventions.md#postgresql). Enforce at most one row in
PostgreSQL. Keep installation ownership separate from authentication and workspace permissions.

| Column              | Purpose                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)` limits the table to one row                                                                                                                                                                                                                                                                                              |
| `owner_user_id`     | `UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT` protects the [application owner](08-security.md#initial-application-owner) from deletion                                                                                                                                                                                                                            |
| `registration_mode` | Provisional [PostgreSQL ENUM](https://www.postgresql.org/docs/current/datatype-enum.html) named `registration_mode`, `NOT NULL`, no database default. The backend supplies the initial [registration mode](08-security.md#registration). Allow `open` and `disabled` in the MVP. [Add](https://www.postgresql.org/docs/current/sql-altertype.html) `invitation-only` at M8. |
| `created_at`        | Initial setup time                                                                                                                                                                                                                                                                                                                                                          |
| `updated_at`        | Last settings change                                                                                                                                                                                                                                                                                                                                                        |

### View preferences

Store saved project view preferences in PostgreSQL per user and project. Explicit URL parameters
override saved preferences. See [navigation defaults](07-ui-ux.md#navigation-and-discovery).

### Workspace IDs and timestamps

Use `id UUID PRIMARY KEY DEFAULT uuidv7()` and the standard
[PostgreSQL definitions and update rules](05-coding-conventions.md#postgresql) for `created_at` and
`updated_at` on `workspaces`. Only changes to the workspace row itself count as modifications.
Creating or editing a task leaves both workspace timestamps unchanged.

### Workspace and project names

Store `workspaces.name` and `projects.name` as `TEXT NOT NULL`. Share
[name validation](06-product-requirements.md#workspaces-and-projects) and enforce uniqueness
separately for projects only. In both frontend and backend, reject names exceeding 2,048 UTF-8 bytes
(2 KiB) before counting [grapheme clusters](https://www.unicode.org/reports/tr29/) with
`Intl.Segmenter` and `granularity: "grapheme"`. A single cluster can contain many code points.

### Workspace time zone

Store the [workspace time zone](06-product-requirements.md#workspaces-and-projects) in
`workspaces.time_zone` as `TEXT NOT NULL`. Use an
[IANA time zone identifier](https://www.iana.org/time-zones) such as `Asia/Jerusalem` so overdue
calculations follow daylight saving changes. Validate on the backend with built-in
[`Intl`](https://tc39.es/ecma402/). Accept supported named IANA identifiers and `UTC`. Exclude
numeric offsets such as `+02:00` even if the runtime accepts them.

### Workspace ownership

Every personal or shared workspace has exactly one owner. Store ownership exclusively in
`workspaces.owner_user_id` using
`owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT`. This
[foreign key](https://www.postgresql.org/docs/current/ddl-constraints.html) blocks deletion of a
user while they own any workspace.

For the MVP, add
[`UNIQUE (owner_user_id)`](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-UNIQUE-CONSTRAINTS)
to `workspaces`. Registration creates the personal workspace. The constraint prevents a second
workspace for the same account, including during concurrent requests.

Centralize workspace permission checks in the backend. Check ownership directly and use
`workspace_members` for additional members when teams are supported. Never duplicate ownership as a
membership role.

### Project name uniqueness

Use a PostgreSQL
[unique B-tree expression index](https://www.postgresql.org/docs/19/indexes-expressional.html) on
`workspace_id` and the
[normalized, case-insensitive project name](06-product-requirements.md#workspaces-and-projects)
across all projects, including archived ones. Index the comparison value directly without hashing.
Enforce the same 2,048-byte UTF-8 limit on the final comparison value because Unicode
transformations can change its size.

### Project keys

Store `projects.project_key` as `TEXT NOT NULL` with `UNIQUE (workspace_id, project_key)`. Validate
the entire key in the backend with `^[A-Z][A-Z0-9]{1,9}$`. Enforce the same pattern in PostgreSQL
with `CHECK (project_key COLLATE "C" ~ '^[A-Z][A-Z0-9]{1,9}$')`. The explicit collation keeps
[character ranges](https://www.postgresql.org/docs/19/functions-matching.html) independent of the
database locale.

### Project key reservations

Store [permanent reservations](06-product-requirements.md#workspaces-and-projects) in `project_keys`
with only `workspace_id UUID NOT NULL` and `project_key TEXT NOT NULL`. Use
`PRIMARY KEY (workspace_id, project_key)`.

- On `project_keys`, require
  `FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE RESTRICT`.
- On `projects`, require the following constraint. It checks for a matching reservation. Only the
  creation transaction checks that the reservation is new.

  ```sql
  FOREIGN KEY (workspace_id, project_key) REFERENCES project_keys(workspace_id, project_key) ON DELETE RESTRICT
  ```

In one [PostgreSQL transaction](https://www.postgresql.org/docs/19/tutorial-transactions.html),
insert a new reservation, the project and its [counter](#project-counters), in that order. Reject a
duplicate reservation even if the original project was deleted. Roll back all three inserts on
failure. Preserve the reservation on archive and permanent project deletion. Use this table to check
key availability.

### Project workspace

Each project belongs to exactly one workspace. Define
`workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT` on `projects` to enforce
the [workspace deletion rule](06-product-requirements.md#workspaces-and-projects).

### Project icons and colors

On `projects`, use `icon TEXT NOT NULL DEFAULT 'folder'` and `color TEXT NOT NULL DEFAULT 'blue'`.
Store stable names and validate them against the approved
[project icon list and color palette](07-ui-ux.md#project-icons-and-colors).

### Project status

On `projects`, plan `status project_status NOT NULL DEFAULT 'active'`. Use the provisional
[PostgreSQL enum](https://www.postgresql.org/docs/current/datatype-enum.html) `project_status` with
`active`, `on_hold`, `completed` and `canceled`, subject to successful TypeScript type inference.
Track archiving separately with [`archived_at`](#project-timestamps).

### Project timestamps

Use the [PostgreSQL timestamp conventions](05-coding-conventions.md#postgresql) for
`projects.created_at` and `projects.updated_at`. Define `archived_at TIMESTAMPTZ DEFAULT NULL`. Set
it to `now()` on archive and clear it to `NULL` on restore. Both actions update `updated_at`, as do
changes to the project name, description, icon, color or status. Creating or editing tasks leaves
project timestamps unchanged.

Define `completed_at` and `canceled_at` on `projects` as `TIMESTAMPTZ DEFAULT NULL`. On entering
Completed or Canceled, set the matching timestamp to the transition time and clear the other. Clear
both on entering Active or On hold. Each re-entry records a new time. Preserve both values whenever
status is unchanged, including edits, archiving and restoration. The backend preserves status on
archive and restore.

Enforce both
[PostgreSQL checks](https://www.postgresql.org/docs/19/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS)
on `projects` with a single write for each status transition.

- `CHECK ((status = 'completed') = (completed_at IS NOT NULL))`

- `CHECK ((status = 'canceled') = (canceled_at IS NOT NULL))`

### Project descriptions

Store the [project description](06-product-requirements.md#workspaces-and-projects) in
`projects.description` as `TEXT DEFAULT NULL`. Store empty or whitespace-only descriptions as SQL
`NULL`.

### Project indexes

Start with three indexes on `projects` only. The primary key on `id` and the
[workspace and project key constraint](#project-keys) create their own indexes. Add the
[unique project name expression index](#project-name-uniqueness). Both composite indexes begin with
`workspace_id` and can support
[workspace lookups](https://www.postgresql.org/docs/19/indexes-multicolumn.html).

### Project counters

Keep task numbering separate from the `projects` row so allocation leaves
[project timestamps](#project-timestamps) unchanged. Store one row per project in `project_counters`
with `project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE` and
`last_task_number INTEGER NOT NULL DEFAULT 0 CHECK (last_task_number >= 0)`.

Increment the counter atomically by one in the task creation transaction, starting task numbers at 1.
Roll back the increment if task creation fails. Task deletion, project archiving and restoration
leave the counter unchanged. Permanent project deletion removes the counter automatically and
preserves the [key reservation](#project-key-reservations).

### Task types

On `tasks`, use `type task_type NOT NULL DEFAULT 'general'`. The PostgreSQL enum `task_type` is
provisional pending successful TypeScript type inference. Map the
[fixed task types](06-product-requirements.md#task-model) to `general`, `feature`, `bug`,
`improvement`, `research`, `documentation`, `maintenance`, `refactoring`, `testing`, `security`,
`design` and `infrastructure`.

### Task status

On `tasks`, use `status task_status NOT NULL DEFAULT 'backlog'`. The PostgreSQL enum `task_status`
is provisional pending successful TypeScript type inference. Map the
[task statuses](06-product-requirements.md#task-model) to `backlog`, `todo`, `in_progress`,
`in_review`, `done` and `canceled`. Track archiving separately in `archived_at`.

### Task priority

On `tasks`, use `priority task_priority NOT NULL DEFAULT 'none'`. The PostgreSQL enum
`task_priority` is provisional pending successful TypeScript type inference. Map the
[task priorities](06-product-requirements.md#task-model) to `urgent`, `high`, `medium`, `low` and
`none`. Use `none` in storage and API responses when no priority is assigned.

### Task timestamps

Apply the [PostgreSQL timestamp conventions](05-coding-conventions.md#postgresql) to
`tasks.created_at` and `tasks.updated_at`. Define `completed_at`, `canceled_at` and `archived_at` as
`TIMESTAMPTZ DEFAULT NULL`. Preserve all timestamps on unchanged saves.

Update `tasks.updated_at` when the title, description, type, status, priority, due date, milestone,
parent or archive state changes. Include label and repository assignment changes and adding,
editing, removing or reordering links, even when stored separately.

Adding or removing a Related to, Blocks or Blocked by relationship updates `updated_at` on both
tasks. Repeating an existing relationship updates neither. A status change on a blocking task
updates only that task, even when the other task's calculated blocked state changes.

Views, comment creation, edits or deletion and renaming an assigned label leave `updated_at`
unchanged. Creating or modifying a subtask leaves the parent timestamp unchanged. Reparenting
updates the subtask itself.

On entering Done or Canceled, set the matching timestamp to the transition time and clear the other.
Clear both on entering any other status. Update status and its timestamps together. Set
`archived_at` to `now()` on archive and clear it on restore. Both actions preserve status and its
timestamps.

Enforce these checks on `tasks`.

- `CHECK ((status = 'done') = (completed_at IS NOT NULL))`
- `CHECK ((status = 'canceled') = (canceled_at IS NOT NULL))`

### Task version

On `tasks`, use `version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)`. Increment it atomically
once per affected task per operation that updates its [modification time](#task-timestamps). Views,
comments and unchanged saves leave it intact. Check [description_version](#task-descriptions)
independently for description edits. Changing the description increments both counters.

For individual task deletion, recheck permission and archive state in the deletion transaction.
Reject unauthorized requests before disclosing changes and block deletion of restored tasks. Compare
the confirmed task version and all
[displayed counts](07-ui-ux.md#individual-task-deletion-confirmation) with current values. Require
fresh confirmation if any differ. Do not check individual comment versions.

### Task due dates

Define `due_date DATE DEFAULT NULL` on `tasks`. Follow the
[date-only API format](#dates-and-timestamps). Apply the
[overdue rule](06-product-requirements.md#overdue-tasks) without storing an `is_overdue` column.

### Task titles

Store the [task title](06-product-requirements.md#task-model) in `tasks.title` as `TEXT NOT NULL`.
In the frontend and backend, enforce the 8 KiB (8,192 UTF-8 bytes) limit before counting visible
characters with `Intl.Segmenter` and `granularity: "grapheme"`.

### Task descriptions

On `tasks`, use `description JSONB DEFAULT NULL` for Lexical editor state and
`description_version INTEGER NOT NULL DEFAULT 0 CHECK (description_version >= 0)` for
[concurrent edits](#concurrent-edits). Store empty descriptions as SQL `NULL`. Increment the version
only when the description changes, including clearing existing content. Unchanged saves and edits to
other fields leave the version intact.

Both frontend and backend must enforce two independent limits per task description. Allow up to
50,000 visible characters and up to 512 KiB (524,288 UTF-8 bytes) of serialized Lexical JSON,
including formatting and metadata. Reject content exceeding either limit without truncation.

### Task relationships

Store at most one [relationship](06-product-requirements.md#task-model) per unordered pair of tasks
in `task_relationships`, regardless of type or direction.

| Column           | PostgreSQL definition                |
| ---------------- | ------------------------------------ |
| `id`             | `UUID PRIMARY KEY DEFAULT uuidv7()`  |
| `project_id`     | `UUID NOT NULL`                      |
| `source_task_id` | `UUID NOT NULL`                      |
| `target_task_id` | `UUID NOT NULL`                      |
| `type`           | `task_relationship_type NOT NULL`    |
| `created_at`     | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

Calculate blocked state dynamically from incoming `blocks` relationships and
[active blockers](06-product-requirements.md#active-blockers). Do not store an `is_blocked` column.

Use only `related_to` and `blocks`. A `related_to` row is mutual. For `blocks`, the source blocks
the target. Show Blocked by on the target using the same row. Never store a separate `blocked_by`
value or inverse row.

Preserve `id` on explicit relationship changes. Enforce pair uniqueness with a
[unique expression index](https://www.postgresql.org/docs/19/sql-createindex.html) on
`(LEAST(source_task_id, target_task_id))` and `(GREATEST(source_task_id, target_task_id))`, in that
order. This orders the UUIDs for comparison only and preserves the stored direction.

Use the existing [`UNIQUE (project_id, id)` constraint](#subtask-storage) on `tasks` to require both
endpoints to belong to the same project. Apply these constraints on `task_relationships`.

- `FOREIGN KEY (project_id, source_task_id) REFERENCES tasks(project_id, id) ON DELETE RESTRICT`
- `FOREIGN KEY (project_id, target_task_id) REFERENCES tasks(project_id, id) ON DELETE RESTRICT`
- `CHECK (source_task_id <> target_task_id)`

For permanent deletion, the backend identifies and removes all incoming and outgoing relationships,
updates [modification times](#task-timestamps) on surviving related tasks, then deletes the task.
Include these steps and any subtask detachment in one transaction. Roll back everything on failure.

#### Task relationship indexes

In addition to the primary key and unique pair index, use two indexes on `task_relationships` for
directional lookups and foreign key checks.

| Index                                              | Columns in order               | Purpose                                 |
| -------------------------------------------------- | ------------------------------ | --------------------------------------- |
| `task_relationships_project_id_source_task_id_idx` | `(project_id, source_task_id)` | Outgoing links and dependency traversal |
| `task_relationships_project_id_target_task_id_idx` | `(project_id, target_task_id)` | Incoming links and blocker checks       |

#### Blocking cycle prevention

The backend must [serialize changes](https://www.postgresql.org/docs/19/explicit-locking.html) to
blocking relationships within each project. Validate and write in one transaction. After acquiring
the lock, use a [recursive PostgreSQL query](https://www.postgresql.org/docs/19/queries-with.html)
against the latest committed links to check whether the proposed target already reaches the source.
Exclude the link being replaced. Follow only `blocks` links, including those involving Done,
Canceled or archived tasks because reopening or restoring them can reactivate dependencies. Reject
self-links and direct or indirect cycles. Preserve the original link on failure.

### Subtask storage

Calculate [subtask progress](06-product-requirements.md#subtask-progress) dynamically from current
subtask records. Do not store progress in the database.

Store regular tasks and [subtasks](06-product-requirements.md#task-behavior) in `tasks`. Use
`parent_task_id UUID DEFAULT NULL` for the parent task UUID. A null value identifies a top-level
task. Change this field in place when attaching or detaching a task.

Apply these constraints to `tasks`.

- `UNIQUE (project_id, id)` provides the
  [required composite reference target](https://www.postgresql.org/docs/19/ddl-constraints.html#DDL-CONSTRAINTS-FK).
- `FOREIGN KEY (project_id, parent_task_id) REFERENCES tasks(project_id, id) ON DELETE RESTRICT`
  keeps parent and child in the same project.
- `CHECK (parent_task_id <> id)` prevents self-parenting while permitting a null parent.

For hierarchy changes, the backend must
[lock the affected rows](https://www.postgresql.org/docs/19/explicit-locking.html) in a consistent
order within a transaction. After locking, verify that the proposed parent is top-level and the
proposed child has no children before attaching it.

When deleting an individual parent, clear `parent_task_id`, set `updated_at = now()` and increment
[`version`](#task-version) on all its subtasks before deleting the parent. For archived subtasks,
change only these three fields. Preserve `archived_at`, status and content. Roll back the entire
transaction on failure.

### Standalone task links

Store each standalone link in `task_links`. Apply the
[task link security rules](08-security.md#task-link-security). Links embedded in descriptions remain
in Lexical content.

Compare the entire serialized URL (`url.href`) exactly, including scheme, path, query and fragment.
Apply no additional trailing slash normalization. The URL API normalizes an empty HTTP or HTTPS path
to `/` but preserves the distinction between `/docs` and `/docs/`.

All standalone link writers must
[lock the parent task row](https://www.postgresql.org/docs/19/explicit-locking.html) with
`SELECT ... FOR UPDATE` in a transaction. For creation and edits, check the serialized URL against
other links on that task in a separate statement after acquiring the lock. At
[Read Committed](https://www.postgresql.org/docs/19/transaction-iso.html), this sees changes
committed while waiting. Exclude the edited link itself. Reject duplicates with HTTP `409 Conflict`
and roll back. Otherwise save and commit together. This supports 8 KiB URLs without hashing or a
full-URL unique index. Direct writes bypassing this protocol can introduce duplicates.

Enforce `UNIQUE (task_id, position) DEFERRABLE INITIALLY IMMEDIATE` on `task_links`. PostgreSQL
checks uniqueness at the end of each statement by default. For a multi-statement reorder that
temporarily duplicates positions,
[defer this constraint](https://www.postgresql.org/docs/19/sql-set-constraints.html) until commit.

Use only the primary key index on `id` and the unique index on `(task_id, position)` initially. The
latter supports retrieving links in order for one task.

While holding the parent task lock, maintain consecutive positions starting at 0 for each task.
Append new links, renumber affected links on reorder and close gaps on deletion in the same
transaction.

For standalone `display_name`, reject line breaks and control characters. Trim surrounding
whitespace and store empty or omitted names as SQL `NULL` on creation. Clearing a name also sets it
to `NULL`. Allow Unicode and emoji up to 100 visible characters and 2 KiB (2,048 UTF-8 bytes), using
the [shared counting method](#workspace-and-project-names).

| Column         | PostgreSQL definition                                  |
| -------------- | ------------------------------------------------------ |
| `id`           | `UUID PRIMARY KEY DEFAULT uuidv7()`                    |
| `task_id`      | `UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE` |
| `url`          | `TEXT NOT NULL`                                        |
| `display_name` | `TEXT DEFAULT NULL`                                    |
| `position`     | `INTEGER NOT NULL CHECK (position >= 0)`               |
| `created_at`   | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |
| `updated_at`   | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |

### Project repositories

Store [repository references](06-product-requirements.md#repository-references) in `repositories`
without a `provider` column. For `name`, reuse the
[shared grapheme counting and size limits](#workspace-and-project-names) and
[project name comparison rules](#project-name-uniqueness). Apply the 2 KiB UTF-8 limit to both the
name and its comparison value. Scope uniqueness to `project_id`.

| Column        | PostgreSQL definition                |
| ------------- | ------------------------------------ |
| `id`          | `UUID PRIMARY KEY DEFAULT uuidv7()`  |
| `project_id`  | `UUID NOT NULL`                      |
| `name`        | `TEXT NOT NULL`                      |
| `url`         | `TEXT NOT NULL`                      |
| `description` | `TEXT DEFAULT NULL`                  |
| `created_at`  | `TIMESTAMPTZ NOT NULL DEFAULT now()` |
| `updated_at`  | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

For repository creation and URL changes, reuse the
[standalone link comparison and locking rules](#standalone-task-links) with the project as the
parent. Lock the project row with `SELECT ... FOR UPDATE` in a Read Committed transaction. In a
separate statement after locking, compare the full `url.href` against other repositories in that
project, excluding the edited record. Preserve path case, non-root trailing slashes and `.git`
suffixes. Roll back duplicates with HTTP `409 Conflict`. Otherwise commit the write in the same
transaction.

Apply the [project description storage rules](#project-descriptions) to `repositories.description`.
Store same-project assignments in `task_repositories` with `PRIMARY KEY (task_id, repository_id)`.
Keep `project_id` outside the primary key for same-project checks.

| Column          | PostgreSQL definition                |
| --------------- | ------------------------------------ |
| `project_id`    | `UUID NOT NULL`                      |
| `task_id`       | `UUID NOT NULL`                      |
| `repository_id` | `UUID NOT NULL`                      |
| `created_at`    | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

#### Repository constraints and deletion

On `repositories`, define `FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT` and
`UNIQUE (project_id, id)`. Use that unique key and the [existing task constraint](#subtask-storage)
as targets for these foreign keys on `task_repositories`.

- `FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON DELETE CASCADE`
- `FOREIGN KEY (project_id, repository_id) REFERENCES repositories(project_id, id) ON DELETE RESTRICT`

After [confirmation](07-ui-ux.md#repository-reference-removal), remove the assignments, update
`updated_at` and record one removal event for each affected task, then delete the internal
reference. Perform these writes in one transaction and roll back all changes on failure.

#### Repository indexes

On `repositories`, add a unique B-tree expression index on `project_id` and the normalized,
case-insensitive repository name. Reuse the
[project name comparison strategy](#project-name-uniqueness).

On `task_repositories`, add `task_repositories_project_id_repository_id_idx` on
`(project_id, repository_id)` for filtering tasks, counting affected tasks before removal, removing
assignments and checking foreign keys.

### Project labels

Store each [project label](06-product-requirements.md#task-behavior) once in `labels`. Reuse
[name validation](#workspace-and-project-names) with the shorter label character limit. Apply the
[project name comparison rules](#project-name-uniqueness) within each project, including the 2 KiB
UTF-8 limit on both the name and its comparison value.

| Column       | PostgreSQL definition                |
| ------------ | ------------------------------------ |
| `id`         | `UUID PRIMARY KEY DEFAULT uuidv7()`  |
| `project_id` | `UUID NOT NULL`                      |
| `name`       | `TEXT NOT NULL`                      |
| `color`      | `TEXT NOT NULL DEFAULT 'gray'`       |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

Store assignments in `task_labels` with `PRIMARY KEY (task_id, label_id)`. Keep `project_id` outside
the primary key. The task and label must belong to the same project.

| Column       | PostgreSQL definition                |
| ------------ | ------------------------------------ |
| `project_id` | `UUID NOT NULL`                      |
| `task_id`    | `UUID NOT NULL`                      |
| `label_id`   | `UUID NOT NULL`                      |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

#### Label constraints and deletion

On `labels`, define `FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT` and
`UNIQUE (project_id, id)`. Use that unique key and the [existing task constraint](#subtask-storage)
as targets for these foreign keys on `task_labels`.

- `FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON DELETE CASCADE`
- `FOREIGN KEY (project_id, label_id) REFERENCES labels(project_id, id) ON DELETE RESTRICT`

Permanent task deletion removes its assignments and preserves the labels. To delete a label, the
backend identifies all affected tasks, including archived tasks, removes the assignments, updates
each affected task's `updated_at` and records the removal in each task's activity before deleting
the label. Run all steps in one transaction and roll back on failure.

#### Label indexes

On `labels`, add a unique B-tree expression index on `project_id` and the normalized,
case-insensitive label name. Reuse the [project name comparison strategy](#project-name-uniqueness)
to enforce uniqueness within each project.

On `task_labels`, add `task_labels_project_id_label_id_idx` on `(project_id, label_id)` for label
filters, deletion impact counts, assignment removal and foreign key checks.

### Task indexes

In addition to the primary key and unique constraints on `tasks`, use three non-unique B-tree
indexes.

| Index                                         | Definition                                                                  | Purpose                                                                                                                                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tasks_project_id_updated_at_task_number_idx` | `(project_id, updated_at DESC, task_number DESC) WHERE archived_at IS NULL` | [Default task list order](06-product-requirements.md#task-sorting) for non-archived tasks                                                                                                        |
| `tasks_project_id_parent_task_id_idx`         | `(project_id, parent_task_id)`                                              | Find subtasks for progress and [parent deletion](#subtask-storage), including archived children                                                                                                  |
| `tasks_project_id_milestone_id_idx`           | `(project_id, milestone_id) WHERE milestone_id IS NOT NULL`                 | Find assigned tasks for [progress and completion warnings](06-product-requirements.md#milestone-progress). Include archived assignments for [milestone deletion](#milestone-assignment-storage). |

### Task identifiers

On `tasks`, use `id UUID PRIMARY KEY DEFAULT uuidv7()` for internal relationships. Define
`project_id UUID NOT NULL REFERENCES projects(id) ON DELETE RESTRICT` and
`task_number INTEGER NOT NULL CHECK (task_number > 0)` with `UNIQUE (project_id, task_number)`.
Allocate the number from the [project counter](#project-counters). Derive the display identifier
(for example, `WEB-42`) from the [project key](#project-keys), a hyphen and the task number. Do not
store the combined identifier.

### Project archive protection

Enforce [archived project restrictions](06-product-requirements.md#archived-projects) in shared
backend services for both REST and MCP. Check the parent project when writing to a child record.
Archive and restore the project itself without cascading changes to its contents.

### Permanent project deletion

For a [confirmed project deletion](06-product-requirements.md#permanent-project-deletion), the
backend explicitly deletes dependent project data, including all tasks, before deleting the project
in the same transaction. Roll back the entire transaction if any step fails. Keep the
[key reservation](#project-key-reservations) and let PostgreSQL remove the
[counter](#project-counters).

### Task comments and activity

Store user and AI comments in `task_comments` and immutable task changes in `task_activity`. For the
[task timeline](06-product-requirements.md#comments-and-activity), combine records from both tables
when reading All. Read only `task_comments` for Comments and only `task_activity` for Changes.

#### Task activity records

For each successful operation that changes a task, group all
[tracked changes](06-product-requirements.md#comments-and-activity) to that task in one immutable
`task_activity` record. Apply this rule to human, AI and automatic changes.

Save each operation and all its activity records in
[one database transaction](https://www.postgresql.org/docs/current/tutorial-transactions.html). If
any write fails, roll back the entire operation across all affected tasks. Failed operations and
unchanged saves must leave no new activity records.

Use `id UUID PRIMARY KEY DEFAULT uuidv7()` and `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Omit
`updated_at`, `deleted_at` and `version`.

On `task_activity`, use `event_type task_activity_event_type NOT NULL` with no default. The
PostgreSQL enum is provisional pending successful TypeScript type inference for exactly `created`,
`updated`, `archived` and `restored`. Group field and association edits under `updated` with details
in `changes`. Reserve new event types for distinct operations.

Require an explicit `changes JSONB NOT NULL` value with no database default. Use `{}` for `created`,
`archived` and `restored`. Require a non-empty object for `updated`. Enforce these rules in the
application and with a PostgreSQL
[check constraint](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS)
using [`jsonb_typeof`](https://www.postgresql.org/docs/current/functions-json.html) to reject
non-object values, including JSON `null`.

For `updated`, store only changed fields. Key the object by field name and use `from` and `to` for
previous and new values. Define the structure with TypeScript types and validate it against runtime
schemas before writing.

For MVP title and description edits, include only the marker for each changed field in `changes`:
`"title": { "changed": true }` or `"description": { "changed": true }`. Include both when both
change. Clearing the description also counts as a change. Never include title or description text,
excerpts or differences in activity records. This avoids retaining removed content and duplicating
large documents.

For label assignment changes, store only the affected label UUIDs in `changes.labels.added` and
`changes.labels.removed` instead of `from` and `to`. Include both arrays, using `[]` for an empty
side. Record automatic removals in `removed` before deleting a label. Keep IDs in past entries
without copying label names.

For repository assignments, use the same UUID arrays under `changes.repositories.added` and
`changes.repositories.removed`. Include both arrays. Record
[automatic removals](#repository-constraints-and-deletion) in `removed` for every affected task,
including archived tasks. Never store repository names, URLs or descriptions in activity records.

For MVP parent changes, record `changes.parent_task_id` only on the subtask. Use the previous parent
UUID in `from` and the new parent UUID in `to`, with `null` for either absent parent. For
[individual parent deletion](#subtask-storage), record detachment on each surviving subtask in the
deletion transaction, including archived subtasks.

For milestone assignments, store only the previous and new milestone UUIDs in
`changes.milestone_id.from` and `changes.milestone_id.to`. Use `null` for an unassigned side. During
[individual milestone deletion](#milestone-assignment-storage), record each automatic detachment as
an `updated` event in the same transaction, including for archived tasks. Preserve the
[initiating actor and connection](#activity-authorship).

#### Activity deletion

On `task_activity`, use `task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE`. Archiving
and restoring preserve history. Permanent deletion of a task, directly or through project deletion,
removes its activity records. [Surviving subtasks](#subtask-storage) retain their history, including
the detachment entry.

#### Activity authorship

Every MVP `task_activity` record requires `actor_user_id UUID NOT NULL` and uses
`agent_connection_id UUID DEFAULT NULL`. For direct actions, record the acting user and leave the
connection null. For AI actions, record the authorizing user and the specific MCP connection.
Automatic changes such as subtask detachment inherit the attribution of the initiating action.
Follow the [comment attribution rules](#comment-authorship) on revocation.

#### Task activity indexes

In addition to the primary key, use one non-unique B-tree index on `task_activity` named
`task_activity_task_id_created_at_id_idx` on `(task_id, created_at, id)` for
[timeline pagination](#task-timeline-pagination). Defer
[additional indexes](deferred-decisions.md#open-planning-questions) until queries justify their
storage and write costs.

#### Task timeline pagination

Use cursor pagination for All, Comments and Changes as an exception to the
[offset default](#pagination-and-storage). Fetch the latest 25 entries initially. For each earlier
batch, fetch up to 25 entries strictly before the oldest displayed entry in that view. Order entries
by `created_at` ascending, then entry type (changes before comments), then `id` ascending. Derive
the type from the source table. Use the same ordering for cursor comparisons. Reassess the batch
size during performance and usability testing.

#### Task comment storage

Use these columns on `task_comments`.

| Column                | PostgreSQL definition                                  |
| --------------------- | ------------------------------------------------------ |
| `id`                  | `UUID PRIMARY KEY DEFAULT uuidv7()`                    |
| `task_id`             | `UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE` |
| `author_user_id`      | `UUID NOT NULL`                                        |
| `agent_connection_id` | `UUID DEFAULT NULL`                                    |
| `body`                | `TEXT NOT NULL`                                        |
| `version`             | `INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)`      |
| `created_at`          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |
| `updated_at`          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |

Require the expected `version` for web and MCP comment edits. Check it atomically with the write and
apply the [conflict rules](#concurrent-edits) to stale edits. Increment `version` by one and update
`updated_at` only when the stored `body` changes. Preserve both on identical saves and metadata-only
changes. Keep `created_at` fixed. Derive the edited indicator from `updated_at <> created_at`.

#### Task comment indexes

Beyond the primary key, use one B-tree index on `task_comments` named
`task_comments_task_id_created_at_id_idx` on `(task_id, created_at, id)`. It supports either
chronological direction within a task, with `id` breaking timestamp ties. Reconsider additional
indexes when query performance warrants them.

#### Comment deletion

Permanently deleting a task, directly or through project deletion, cascades to all its comments,
including those by other users and AI agents. Use the
[task or project confirmation](07-ui-ux.md#affected-comment-counts) without individual comment
confirmations or comment version checks.

For individual deletion, require the comment `version` shown at
[confirmation](07-ui-ux.md#comment-deletion-conflicts). Recheck
[authorization](08-security.md#comment-permissions) at deletion time and reject lost access before
disclosing changes. Check the expected version atomically with permanent deletion of the
`task_comments` row. For an authorized request against a changed comment, preserve the row and
return HTTP `409 Conflict`. Omit `deleted_at` and `deleted_by`. Never copy comment bodies into
application logs or activity history. Existing backups may contain deleted comments until their
[normal expiration](10-development-workflow.md#hosting-and-recovery-direction).

#### Comment authorship

In [task comments](#task-comment-storage), store the responsible user in `author_user_id`. Use
`agent_connection_id` for the [MCP connection](11-ai-agents.md#runtime-mcp-integration). Human
comments leave it null. Agent comments record both the user who authorized the connection and the
specific connection that wrote the comment. Agents do not require separate user accounts.

Revocation preserves existing comments, both author identifiers and the original connection name.
Never clear `agent_connection_id` or reassign old comments to a replacement connection.

### Idea storage

Store [project ideas](06-product-requirements.md#ideas) in `ideas`.

| Column                | PostgreSQL definition                                         |
| --------------------- | ------------------------------------------------------------- |
| `id`                  | `UUID PRIMARY KEY DEFAULT uuidv7()`                           |
| `project_id`          | `UUID NOT NULL REFERENCES projects(id) ON DELETE RESTRICT`    |
| `title`               | `TEXT NOT NULL`                                               |
| `description`         | `JSONB DEFAULT NULL`                                          |
| `description_version` | `INTEGER NOT NULL DEFAULT 0 CHECK (description_version >= 0)` |
| `version`             | `INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)`             |
| `status`              | `idea_status NOT NULL DEFAULT 'new'`                          |
| `created_by_user_id`  | `UUID NOT NULL`                                               |
| `created_at`          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                          |
| `updated_at`          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                          |
| `archived_at`         | `TIMESTAMPTZ DEFAULT NULL`                                    |

Map the [idea statuses](06-product-requirements.md#ideas) to `new`, `exploring`, `planned` and
`rejected`. The PostgreSQL enum `idea_status` is provisional pending TypeScript type inference at
M0.5.

Use the same [title validator](#task-titles) for ideas and tasks in both the frontend and backend.
Share the [description storage, limits and version rules](#task-descriptions),
[validation](08-security.md#task-description-validation) and
[conflict handling](07-ui-ux.md#task-description-conflicts).

Archiving or restoring a project preserves its ideas. During
[permanent project deletion](#permanent-project-deletion), explicitly delete active and archived
ideas before deleting the project.

#### Idea timestamps

Follow the [PostgreSQL timestamp conventions](05-coding-conventions.md#postgresql). The backend
updates `ideas.updated_at` when the title, description, status, archive state or task associations
change, and when standalone links are added, edited, removed or reordered. Viewing an idea, saving
unchanged values or editing an associated task leaves its timestamps unchanged. Set `archived_at` on
archive and clear it on restore. Omit `planned_at`, `rejected_at` and `deleted_at` for the MVP.

#### Idea version

Increment `ideas.version` atomically once per operation that updates the
[idea modification time](#idea-timestamps), including automatic association removals. Preserve it on
unchanged saves. For description edits, check `description_version` independently so unrelated
changes do not block a save. A description change increments both counters.

#### Individual idea deletion

On every [confirmation](07-ui-ux.md#individual-idea-deletion-confirmation), recheck current
authorization, archive state, the [idea version](#idea-version) shown at confirmation and the
displayed counts in the same transaction as deletion. Reject lost access before disclosing any
changes. Delete only if the idea is still archived and the confirmed information is current. A
restore, edit and subsequent archive must invalidate the original confirmation even if counts match.
Compare both total and archived task counts even when the version matches.

#### Idea indexes

In addition to the primary key and unique constraint on `ideas`, add one non-unique partial B-tree
index, `ideas_project_id_updated_at_id_idx` on
`(project_id, updated_at DESC, id DESC) WHERE archived_at IS NULL`. It supports
[sorting non-archived ideas](06-product-requirements.md#idea-sorting) within a project by update
time in either direction.

#### Idea search

Implement [idea search](06-product-requirements.md#idea-search) with the shared PostgreSQL
[task title search](#task-search) logic, including project authorization, parameter binding and
literal substring matching. Omit the task identifier comparison. No additional dependencies or
external search service are needed.

### Idea and task associations

Store the [many-to-many relationship](06-product-requirements.md#ideas) in `idea_tasks`. Use
`PRIMARY KEY (idea_id, task_id)` without a separate `id`.

| Column       | PostgreSQL definition                |
| ------------ | ------------------------------------ |
| `idea_id`    | `UUID NOT NULL`                      |
| `task_id`    | `UUID NOT NULL`                      |
| `project_id` | `UUID NOT NULL`                      |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` |

Associations are created or removed, so omit `updated_at` and `deleted_at`. Recreating an
association records a new creation time.

Add `UNIQUE (project_id, id)` to `ideas` and reuse the
[existing unique constraint on tasks](#subtask-storage). Enforce same-project associations with both
foreign keys on `idea_tasks`.

- `FOREIGN KEY (project_id, idea_id) REFERENCES ideas(project_id, id) ON DELETE CASCADE`
- `FOREIGN KEY (project_id, task_id) REFERENCES tasks(project_id, id) ON DELETE CASCADE`

Before permanently deleting a task, the backend sets `updated_at = now()` on each linked idea that
will survive, including archived ideas. Preserve `archived_at`. Perform these updates in the
deletion transaction before the cascade removes the associations.

#### Idea association indexes

Use the [primary key](#idea-and-task-associations) index to find tasks for an idea. Add one
non-unique B-tree index, `idea_tasks_project_id_task_id_idx` on `(project_id, task_id)`, to find
ideas for a task within its project and locate associations during task deletion.

### Standalone idea links

Store standalone links in `idea_links`. Mirror the
[task link schema and rules](#standalone-task-links), replacing `task_id` with
`idea_id UUID NOT NULL REFERENCES ideas(id) ON DELETE CASCADE`. Use
`UNIQUE (idea_id, position) DEFERRABLE INITIALLY IMMEDIATE`. Lock the parent idea for writes. Share
the validation, URL comparison, duplicate detection and ordering logic with task links. Keep
embedded links in the Lexical description.

### Milestone storage

Store [project milestones](06-product-requirements.md#milestones) in `milestones`.

| Column                | PostgreSQL definition                                         |
| --------------------- | ------------------------------------------------------------- |
| `id`                  | `UUID PRIMARY KEY DEFAULT uuidv7()`                           |
| `project_id`          | `UUID NOT NULL REFERENCES projects(id) ON DELETE RESTRICT`    |
| `title`               | `TEXT NOT NULL`                                               |
| `description`         | `JSONB DEFAULT NULL`                                          |
| `description_version` | `INTEGER NOT NULL DEFAULT 0 CHECK (description_version >= 0)` |
| `target_date`         | `DATE DEFAULT NULL`                                           |
| `status`              | `milestone_status NOT NULL DEFAULT 'active'`                  |
| `completed_at`        | `TIMESTAMPTZ DEFAULT NULL`                                    |
| `canceled_at`         | `TIMESTAMPTZ DEFAULT NULL`                                    |
| `created_at`          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                          |
| `updated_at`          | `TIMESTAMPTZ NOT NULL DEFAULT now()`                          |
| `archived_at`         | `TIMESTAMPTZ DEFAULT NULL`                                    |
| `version`             | `INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)`             |
| `created_by_user_id`  | `UUID NOT NULL`                                               |

Map [milestone statuses](06-product-requirements.md#milestone-status-transitions) to `active`,
`completed` and `canceled`. The PostgreSQL enum `milestone_status` is provisional pending TypeScript
type inference at M0.5.

Use the [date-only API format](#dates-and-timestamps) for `target_date`. Calculate
[overdue status](06-product-requirements.md#milestone-target-dates) dynamically without an
`is_overdue` column.

Share the [description storage, limits and version rules](#task-descriptions),
[validation](08-security.md#task-description-validation) and
[conflict handling](07-ui-ux.md#task-description-conflicts) with tasks and ideas.

Configure the shared [title validator](#task-titles) with the
[milestone byte limit](06-product-requirements.md#milestones) in both frontend and backend. Use a
unique B-tree expression index on `project_id` and the normalized, case-insensitive title across all
statuses. Follow the [project name comparison strategy](#project-name-uniqueness).

Define `UNIQUE (project_id, id)` as the reference target for same-project task assignments.
Archiving and restoring a project preserve its milestones. During
[permanent project deletion](#permanent-project-deletion), explicitly delete milestones before
deleting the project in the same transaction.

Calculate [milestone progress](06-product-requirements.md#milestone-progress) from current task
assignments, statuses and archive states. Do not store a percentage.

#### Milestone assignment storage

Store each optional [milestone assignment](06-product-requirements.md#milestone-assignments)
directly on `tasks` as `milestone_id UUID DEFAULT NULL`. Enforce project isolation with
`FOREIGN KEY (project_id, milestone_id) REFERENCES milestones(project_id, id) ON DELETE RESTRICT`.

For individual milestone deletion, the backend clears `milestone_id`, sets `updated_at = now()` and
increments the [task version](#task-version) once on each assigned task before deleting the
milestone. Include archived tasks without changing their archive state, status or content. Perform
all writes in one transaction and roll back on failure.

#### Milestone deletion checks

Increment `milestones.version` atomically once per operation that changes the
[modification time](#milestone-timestamps) or archive state, including assignment changes, archiving
and restoring. Preserve it on unchanged saves. Keep `description_version` independent for concurrent
description edits. A description change increments both counters.

On each [individual deletion confirmation](07-ui-ux.md#individual-milestone-deletion-confirmation),
recheck permissions and archive state before disclosing changes. Reject lost access or a restored
milestone. Compare the confirmed version and both task counts with current values in the same
transaction as [detachment and deletion](#milestone-assignment-storage). Require fresh confirmation
if any differ, even when only the archived task count changed.

#### Milestone timestamps

Follow the [PostgreSQL timestamp conventions](05-coding-conventions.md#postgresql). The backend
updates `milestones.updated_at` without triggers when the title, description, target date, status or
assigned task membership changes. Moving a task updates both milestones. Removing a task, including
through permanent task deletion, updates the original milestone even when archived. Preserve its
status, `archived_at`, `completed_at` and `canceled_at`. For a surviving task, apply the
[task version rules](#task-version) when its assignment changes. Views, unchanged saves and edits to
assigned tasks, including completion and other progress changes without reassignment, leave
milestone timestamps unchanged.

For [milestone archiving](06-product-requirements.md#milestone-archive-and-deletion), set
`archived_at` on archive and clear it on restore. Both operations preserve `created_at`,
`updated_at`, `completed_at` and `canceled_at`.

#### Milestone status timestamps

On entering Completed or Canceled, set the matching timestamp to the transition time and clear the
other. Both timestamps are null on creation and reopening. Each re-entry records a new time.
Preserve both timestamps when status is unchanged.

#### Milestone indexes

Start with only the three indexes defined by [milestone storage](#milestone-storage). These are the
primary key on `id`, the unique constraint on `(project_id, id)` and the unique expression index on
`project_id` and the normalized title. Require measured query performance evidence before adding
indexes.

#### Milestone search

Use the same PostgreSQL [title search logic](#idea-search) as ideas and tasks for
[milestone search](06-product-requirements.md#milestone-search), without an identifier lookup or
additional dependencies.

### Document storage

Store [project documents](06-product-requirements.md#documents) in `documents`.

| Column               | PostgreSQL definition                                      |
| -------------------- | ---------------------------------------------------------- |
| `id`                 | `UUID PRIMARY KEY DEFAULT uuidv7()`                        |
| `project_id`         | `UUID NOT NULL REFERENCES projects(id) ON DELETE RESTRICT` |
| `title`              | `TEXT NOT NULL`                                            |
| `content`            | `JSONB NOT NULL`                                           |
| `content_version`    | `INTEGER NOT NULL DEFAULT 0 CHECK (content_version >= 0)`  |
| `created_by_user_id` | `UUID NOT NULL`                                            |
| `updated_by_user_id` | `UUID NOT NULL`                                            |
| `created_at`         | `TIMESTAMPTZ NOT NULL DEFAULT now()`                       |
| `updated_at`         | `TIMESTAMPTZ NOT NULL DEFAULT now()`                       |
| `archived_at`        | `TIMESTAMPTZ DEFAULT NULL`                                 |
| `version`            | `INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)`          |

On creation or Markdown import, set both user IDs to the creating or importing user. Keep
`created_by_user_id` fixed. Update `updated_by_user_id` only on a successful title or content
change. Preserve both on unchanged saves.

Supply a [validated Lexical editor state](08-security.md#document-content-validation) explicitly on
insert. No database default. For blank documents, serialize a root containing an empty paragraph so
[Lexical can load the saved state](https://lexical.dev/docs/concepts/editor-state). Keep a single
source of content. Convert Markdown on import and export without storing a second copy.

Use the shared [milestone title validator](#milestone-storage) for
[document titles](06-product-requirements.md#documents) in both frontend and backend. On
`documents`, enforce uniqueness with a B-tree expression index on `project_id` and the normalized,
case-insensitive title using the [project name comparison strategy](#project-name-uniqueness).

Archiving and restoring a project preserve its documents. During
[permanent project deletion](#permanent-project-deletion), explicitly delete its documents before
deleting the project in the same transaction.

#### Document renames

Send the original saved title and the proposed title. Atomically update the title only if the stored
title still matches the original exactly, including capitalization. Use the
[case-insensitive comparison](#document-storage) only for uniqueness across documents. On mismatch,
preserve the stored title and return HTTP `409 Conflict` through REST. Apply the
[conflict rules](#concurrent-edits) on every retry. Renaming neither checks nor changes
`content_version`. No `title_version` is needed. A title changed and then restored to its original
value passes the comparison.

#### Document lifecycle

Apply the [timestamp conventions](05-coding-conventions.md#postgresql). For title or content
changes, archive and restore, update `updated_at` and atomically increment `version` once per
operation. Set `archived_at` on archive and clear it on restore. Preserve timestamps and counters on
unchanged saves. Keep [content versioning](#document-content-version) independent.

For individual permanent deletion, verify permission, archived state and the confirmed `version` in
the deletion transaction. Require fresh confirmation after changes. Preserve the
[project deletion exception](#permanent-project-deletion).

#### Document list

Use the [shared title search](#idea-search) within the authorized project. For the
[default document list](06-product-requirements.md#documents), add the partial B-tree index
`documents_project_id_updated_at_id_idx` on
`(project_id, updated_at DESC, id DESC) WHERE archived_at IS NULL`.

#### Document content version

Apply the [concurrent edit rules](#concurrent-edits) to web content writes.
[MVP MCP tools](11-ai-agents.md#runtime-mcp-integration) cannot access documents. Check the expected
`content_version` and increment it atomically with each actual content change. Renames and unchanged
saves leave it intact. Reject conflicting stale saves without overwriting stored content. On retry,
check the version used for the [manual merge](07-ui-ux.md#document-edit-conflicts).

#### Document size limits

Enforce two independent limits in the frontend and backend. Allow up to 100,000 visible characters
and 768 KiB (786,432 UTF-8 bytes) of serialized Lexical content JSON, including formatting and
metadata. Reject content exceeding either limit without truncation. The
[Fastify request limit](04-configuration.md#fastify) applies separately to the entire request body.

### File and object storage

Store projects, tasks, comments and external links in PostgreSQL. Store rich-text descriptions and
document content as JSONB. Process Markdown imports and exports without retaining uploaded or
generated files. Defer attachments, image uploads, object storage services and related dependencies
until the [post-MVP storage review](deferred-decisions.md#attachments).

### Dates and timestamps

Use the [PostgreSQL column types](05-coding-conventions.md#postgresql) for each kind of value.

- Timestamps represent instants. Send ISO 8601 timestamps in UTC with a trailing `Z` and display
  them in the user’s local time zone.
- Calendar dates represent days. Return PostgreSQL `DATE` values as `YYYY-MM-DD` strings. Preserve
  that format across the API. Display the same calendar day in every time zone, including for due
  dates.
