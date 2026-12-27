# Architecture

One pnpm monorepo, a Next.js backend for frontend and a Fastify modular monolith. No direct imports
between applications. Share contracts via OpenAPI. Add shared packages only for real reuse. Follow
the documented layout even if existing code needs refactoring. Obtain approval before material
deviations.

## Application boundaries

- Next.js renders the UI and handles browser requests. Keep form validation for immediate feedback.
  Do not duplicate Fastify business rules.
- Fastify owns the REST API, MCP integration, authentication and authorization. REST and MCP call
  the same business services.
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
│   ├── instrumentation-client.ts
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
│   ├── proxy.ts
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

#### Browser session renewal

Use `GET /api/v1/sessions/current` for read-only validation and reconciliation. Server Components
call Fastify directly for initial reads. For interactive reconciliation use a same-origin Next.js
GET Route Handler with `Cache-Control: no-store`, the same per-tab coordination and outage cooldown
as renewal, and no automatic mutation replay. Return only
[approved metadata](08-security.md#browser-authentication-responses), including `renewAfter`. Apply
[request-scoped deduplication and no-store rules](04-configuration.md#caching). Never renew or
change cookies during a GET or Server Component render.

Use native `fetch` and a Next.js Route Handler for `POST /api/v1/sessions/current/renew`. This
exception to Server Actions handles cookie propagation and
[filtered responses](08-security.md#browser-authentication-responses). Fastify controls
[renewal eligibility](08-security.md#session-lifetime-and-renewal). Require the
[browser mutation safeguards](08-security.md#csrf-protection) and a JSON body containing only `mode`
set to `renew` or `cookie-only`. Reject client-supplied session IDs, tokens, expiration times,
renewal deadlines and extra fields.

Use one small client component in the authenticated layout. Centralize
[interaction handling](https://react.dev/learn/separating-events-from-effects) and keep only
in-memory scheduling state. Use no interaction history, persistent scheduling data, cross-tab leader
election, background worker, extra library or database column.

In `apps/web/src/features/auth/`, import each operation directly from its owner.

- `browser-session.ts` owns the per-tab coordinator and cross-tab transport. Keep mutable state
  private and independent of React. Use `synchronizeSession` for identity and scheduling,
  `observeBrowser` for fresh reads and `renewIfDue` for eligible interactions.
- `session-context.ts` defines providers' contexts and consumer hooks, including
  `usePrivateOverlay`. It depends on neither the coordinator nor the lifecycle hook.
- `use-browser-session.ts` calls the coordinator. Keep visibility versions, pending verification,
  browser listeners, disclosure decisions and focus restoration local to the lifecycle effect.
  `boundary.tsx` connects the hook to the provider. Preserve account and session keys.

When a view supplies `canStart` to `observeBrowser`, recheck permission after waiting for
outstanding work and before starting any subsequent lookup, including recursive coordination.
Mutation callers omit the guard. The effect checks freshness again before applying the result.

- Check eligibility on intentional foreground navigation, task creation or editing, authenticated
  form use, keyboard actions and touch. Renewal and unrelated user actions must not depend on each
  other's success.
- Never trigger renewal from mounting, rendering,
  [prefetching](https://nextjs.org/docs/app/guides/prefetching), automatic revalidation, background
  requests, hover, mouse movement, focus or visibility changes alone. Do not poll, send heartbeats
  or renew on timers.
- Allow one request at a time per tab across renewal, reconciliation and cookie-only recovery.
  Update the schedule from successful responses for the current identity. Keep ordinary
  authenticated operations independent of this limit and cooldown.
- After a temporary failure or rate limit, wait the longer of 30 seconds (provisional) and any valid
  [`Retry-After`](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3) delay. Measure elapsed
  time with the monotonic
  [`performance.now()`](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now) clock.
  Never retry automatically. Check the cooldown on the next deliberate interaction.
- After an interrupted renewal, reconcile with the browser's actual cookie through the read-only GET
  before another attempt. If the deadline advanced, use
  [cookie-only recovery](08-security.md#session-cookie-recovery) on a subsequent deliberate
  interaction. A lookup cannot prove the browser received the updated cookie.

#### Cross-tab authentication

Use
[`BroadcastChannel("taskimum.auth")`](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API)
for best-effort notifications within the same origin and storage partition. Send only predefined
event types for sign-in, sign-out, session replacement and confirmed account changes. Never send
user or session IDs, credentials or personal information. Close the channel on component unmount.
Each `subscribeToSession` cleanup closes only its own channel. Clear the active reference only when
it still points to that channel. Without a subscription, close the temporary sender even if posting
fails. Keep no persistent synchronization state. Defer
[Web Locks](deferred-decisions.md#open-planning-questions).

Apply [cleanup](07-ui-ux.md#session-expiry-and-sign-out) directly in the initiating tab. Never wait
for other tabs. On sign-out, suppress renewal and cookie recovery across tabs and clear scheduling
state. Notifications can invalidate state but cannot grant access. Preserve server enforcement when
messages are missed or the channel is unavailable.

Start every authenticated boundary unverified. Keep private children unmounted during server
rendering and hydration. At the first visible opportunity after mounting, use the coordinator to
read the browser's current session, even if the tab appears to have been visible throughout. Reveal
the view only on a matching session ID. This adds a read per visible authenticated mount and
requires JavaScript. Public sign-in, recovery and completion screens start ready.

This prevents premature display. The
[Next.js response payload](https://nextjs.org/docs/app/getting-started/server-and-client-components)
can still contain data authorized when the server handled the request. Continue enforcing access on
every server read and write.

When a tab becomes hidden, conceal private content immediately and invalidate pending verification
for the view. Include pages initially loaded while hidden. Track visibility separately from session
identity. Preserve renewal scheduling, recovery and the outage cooldown. On return, keep content
concealed until a read started after the return confirms the same session. Coalesce overlapping
focus and visibility checks through the [per-tab coordinator](#browser-session-renewal). Only the
current verification may reveal, restore focus, show an outage or redirect. An obsolete completion
must never clear a newer pending check. Explicit sign-out and cross-tab invalidation take
precedence.

Ignore stale results in client state. A delayed `Set-Cookie` can still change the browser
credential, even after another account signs in. Confirmed revocation prevents restored access.
After failed or unconfirmed sign-out, a delayed cookie may still identify a live session. If
delivery or identity is uncertain, hide private views and reconcile through the read-only
current-session endpoint using the browser's actual credential. Never authorize cached data from a
delayed response. Reset scheduling and the cooldown on session or account changes. Clear
previous-account state on a confirmed account change.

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
3. Use `db/client.ts` to initialize the database pool and verify connectivity and
   [effective permissions](04-configuration.md#permission-provisioning). Check
   [authentication key state](#authentication-key-state) on the primary before owner setup.
4. Initialize business services, complete
   [initial owner setup](08-security.md#initial-application-owner), initialize or load the saved
   [registration mode](08-security.md#registration) and register routes.
5. In `server.ts`, start listening only after initialization succeeds. After successful startup,
   start [scheduled cleanup](08-security.md#scheduled-cleanup).

If a required dependency fails, stop startup with a clear, sanitized error. Never run migrations
automatically at startup.

In `server.ts`, handle `SIGINT` and `SIGTERM` with one shutdown routine. Stop the cleanup timer and
prevent new runs. Call `fastify.close()` only once, even after repeated signals. Reject new requests
and let active requests finish. During shutdown,
[close idle connections](https://nodejs.org/api/http.html#servercloseidleconnections) once both the
request body and response have finished, in either order. If the response finishes first, check for
shutdown when the request ends. Use Fastify’s
[onClose hook](https://fastify.dev/docs/latest/Reference/Hooks/#onclose) to wait for any active
cleanup run before closing the [database pool](04-configuration.md#postgresql-pool). Drain
[outstanding deliveries](#authentication-email-delivery) and release remaining resources before
exiting.

#### Backend modules

Organize modules by business feature. Create only the files each feature needs.

Create each directory under `apps/api/src/modules/` when its
[milestone](12-implementation-plan.md#product-milestones) first needs it. Do not create empty
placeholders.

| Directory       | Responsibility                                                                     |
| --------------- | ---------------------------------------------------------------------------------- |
| `auth/`         | Passwordless authentication, registration and sessions                             |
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

[Authentication transactions](#interrupted-authentication) get one attempt. For other application
transactions that are safe to repeat, retry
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

Read the application version (SemVer) from the repository root `package.json`. Each application uses
the first 12 characters of its own [`GIT_COMMIT_SHA`](04-configuration.md#build-commit), or `null`
when unavailable. Return only the backend's `version` and `commit` from `GET /version`. Log both at
API startup. Keep build metadata out of health responses and public headers. Omit build timestamps,
dependency versions, branch names, author details, email addresses, hostnames and file paths.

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

### Sign-in contracts

Keep Fastify private behind Next.js. Specify strict request and allowlisted response schemas for
each operation, including [errors](#validation-and-error-handling), required confirmations and
checks against trusted account, session or verification context. Apply
[intent-aware eligibility](08-security.md#registration). Expose no standalone registration or
sign-in verification mutation.

| Method and path                              | Request                                                          |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/v1/auth/registration-availability` | No body, email or query parameters                               |
| `POST /api/v1/auth/sign-in-codes`            | Required strings `email` and `intent`                            |
| `POST /api/v1/auth/sessions`                 | Strings `email`, `code`, `intent` and optional string `timeZone` |

Read availability during server rendering. Apply [general API limits](08-security.md#rate-limiting).
Allowlist only `{"registrationAvailable":true}` or `{"registrationAvailable":false}` on 200.
Distinguish a failed lookup from a confirmed disabled mode. Never cache, poll or authorize
registration from this [display hint](07-ui-ux.md#authentication-entry).

Use [Server Actions](https://nextjs.org/docs/app/guides/authentication) for both mutations.
Independently validate each action and enforce
[account switching](08-security.md#session-navigation-and-privacy) in Fastify. Require exactly
`"sign-in"` or `"register"` as `intent` on issuance, resend and submission. Reject missing or
unsupported values. For both POST routes require `application/json`, including the UTF-8 charset
form, explicitly.
[Fastify also parses plain text](https://fastify.dev/docs/latest/Reference/ContentTypeParser/).
Return 415 for an unsupported type or a body without a type. Keep the
[body limit](04-configuration.md#fastify). Reject query parameters and extra body fields. Apply
[email normalization](08-security.md#email-normalization), the
[six-digit code format](08-security.md#email-verification-codes),
[origin checks](08-security.md#csrf-protection) and
[trusted IP rules](08-security.md#client-ip-handling). Derive purpose, identity, profile and
registration eligibility on the server.

Pass the browser-detected `timeZone` only to personal workspace creation. Validate the
[time zone](#workspace-time-zone) independently on the backend and use `UTC` when missing or
unsupported. Ignore it for existing users and never overwrite saved settings on sign-in.

Return `Cache-Control: no-store` throughout. For accepted or suppressed issuance, return HTTP 202
with exactly `{"status":"accepted","resendAfterSeconds":60}`. Exclude account status, eligibility,
delivery outcome, identifiers and attempts remaining. Apply the
[authentication allowlist](08-security.md#browser-authentication-responses) on session success.

Use [Problem Details](#validation-and-error-handling) for errors. For both POST routes, serialize
the typed literal `INVALID_VERIFICATION_CODE` explicitly with HTTP 400. Use it for incorrect codes,
absent, expired or exhausted verifications, intent mismatches and rejected registration after
consumption. Keep malformed requests and field errors separate. Preserve 403 for failed origin
checks, 413 for oversized requests, 429 with [`Retry-After`](08-security.md#otp-rate-limits) for
throttling, 503 for unavailable capacity or dependencies and 500 for unexpected failures. Translate
the [browser messages](07-ui-ux.md#otp-resend) by code.

### Reauthentication contracts

Use Next.js Server Actions to call these authenticated Fastify routes. Apply the
[sign-in safeguards](#sign-in-contracts) for strict JSON, origin, CSRF, trusted IP, delivery,
accounting and non-cacheable responses. Reject query parameters and extra fields.

| Method and path                            | Required JSON fields                                                       | Operation                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `POST /api/v1/auth/reauthentication-codes` | `expectedSessionId` (UUIDv7 string)                                        | Request or resend a sign-in code                                            |
| `POST /api/v1/auth/reauthentications`      | `expectedSessionId` (UUIDv7 string), `code` (six ASCII digits as a string) | Consume the code and [replace the initiating session](#session-replacement) |

Apply the [session continuity check](08-security.md#otp-reauthentication) before OTP processing. Use
the existing shared verification record without a separate challenge, signing secret, persistent
browser state or external service.

After request safeguards, authenticate before comparing the expected session. On protected
operations, check independent permissions before requesting recent authentication wherever possible.
Preserve resource concealment. Use [Problem Details](#validation-and-error-handling) with these
distinctions.

| Condition                                                          | Response                                     |
| ------------------------------------------------------------------ | -------------------------------------------- |
| Missing, revoked or expired session                                | `401`                                        |
| Valid session differs from the expected UUID                       | `409 SESSION_CHANGED`                        |
| Insufficient freshness for an otherwise permitted protected action | `403 REAUTHENTICATION_REQUIRED`              |
| Ordinary authorization denial                                      | `403` with the existing distinct denial code |
| Incorrect, expired, missing or exhausted verification              | `400 INVALID_VERIFICATION_CODE`              |
| Rate limit reached                                                 | `429` with `Retry-After`                     |
| Temporary dependency failure                                       | `503`                                        |

### Recovery code contracts

Use the authenticated Fastify routes below for regular users only. Fetch initial status from a
Server Component. Use Next.js Server Actions for mutations. Apply
[session validation](08-security.md#session-cookies), origin and CSRF checks, strict request
validation and `Cache-Control: no-store` throughout.

| Method and path                          | Operation                                                    |
| ---------------------------------------- | ------------------------------------------------------------ |
| `GET /api/v1/recovery-codes/status`      | Read issuance status and current `setVersion` when available |
| `POST /api/v1/recovery-codes`            | Issue the first set during incomplete onboarding             |
| `POST /api/v1/recovery-codes/regenerate` | Replace a complete set after explicit confirmation           |
| `POST /api/v1/recovery-codes/repair`     | Replace an inconsistent set after explicit confirmation      |

Never return codes or digests in status. Only a complete set has a `setVersion`, the immutable slot
1 record UUID. Return it with each newly issued set. Bind all actions and confirmation to the
original authenticated account. Verify continuity against the current session before acting. Never
use a client value to authenticate, select a user or authorize a change.

For initial issuance require `expectedSessionId` (UUIDv7) captured when presenting the action. Match
it against the authenticated session under lock. After reauthentication require a new deliberate
issuance action. Reject stale forms without issuing codes.

Require `expectedSetVersion` for regeneration and regular-user onboarding confirmation. Under the
user lock, validate the [complete current set](#recovery-codes) and compare its version with the one
the user confirmed. On mismatch return `409 RECOVERY_CODES_CHANGED` without changing anything.
Require a new deliberate decision. Only after a match may Fastify mark regular
[onboarding complete](#users). Use no additional confirmation column.

For [repair](08-security.md#recovery-code-repair), require explicit confirmation and
`expectedSessionId` (UUIDv7) for the session that opened the confirmation. The set may lack slot 1.
Use the [session continuity check](#reauthentication-contracts) and reclassify the set under lock.
If another repair or replacement has restored a complete set, return `409 RECOVERY_CODES_CHANGED`
without writing. Two simultaneous repairs may produce at most one replacement.

### Onboarding and identity change contracts

Use these Fastify operations under `/api/v1`. Keep
[owner recovery](08-security.md#application-owner-recovery) exclusive to `pnpm admin:recover`.

| Method | Path                                       | Operation                                                                       |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------- |
| PATCH  | `/users/me/display-name`                   | Save the authenticated user's validated display name                            |
| POST   | `/users/me/onboarding/complete`            | Confirm completion for the authenticated account                                |
| POST   | `/auth/account-recovery-codes`             | Request or deliberately resend a replacement-address OTP                        |
| POST   | `/auth/account-recoveries`                 | Confirm regular recovery with the same saved code and replacement OTP           |
| POST   | `/users/me/email-change/current-codes`     | Request current-address verification                                            |
| POST   | `/users/me/email-change/replacement-codes` | Verify the current address and issue the replacement OTP, or authorize a resend |
| POST   | `/users/me/email-change`                   | Confirm the replacement address and commit the change                           |

Bind display-name saves and onboarding confirmation to the original authenticated account. Recheck
continuity under lock before writing. Reject stale forms after an account switch. Require
[current-set confirmation](#recovery-code-contracts) for regular users. The owner skips recovery
code setup. Only the backend sets [completion](#users).

Apply the [identity change proofs and deadlines](08-security.md#identity-changes) throughout. Use
the [shared account transaction](#account-email-update) after independent OTP consumption.

### Personal security activity

Use `GET /api/v1/users/me/security-events` for the
[activity list](07-ui-ux.md#personal-security-activity). Apply the
[session and privacy rules](08-security.md#security-events) in Fastify. Reject query parameters and
client-supplied user IDs. Use strict Zod schemas, generated OpenAPI and TypeScript contracts,
[response validation](#validation-and-error-handling) and `Cache-Control: no-store`.

Return HTTP 200 with exactly `retentionDays` (the configured integer
[`SECURITY_EVENT_RETENTION_DAYS`](04-configuration.md#api-variables-from-planning)) and `events`
(the [latest eligible rows](#security-events)). Return `events: []` with the same retention period
when there are no matches. Include only these fields per event.

| Field                       | Value                                                                    |
| --------------------------- | ------------------------------------------------------------------------ |
| `eventType`, `outcome`      | [Security event codes](08-security.md#security-event-types-and-outcomes) |
| `browserFamily`, `osFamily` | [Device labels](#device-labels), each a string or `null`                 |
| `ipAddress`                 | [Client IP address](#ip-address-columns) as a string or `null`           |
| `createdAt`                 | [UTC timestamp](#dates-and-timestamps)                                   |

### Administration contracts

Keep the routes in `apps/web/src/app/admin/`. Place the shared administration panel, About,
Registration, draft provider and draft context in `apps/web/src/features/administration/`. Import
authentication controls directly from `features/auth/`. Authentication may link to `/admin` and
enforce owner access without importing the administration feature.

Keep `authorizeOwner` private to `administration/actions.ts` alongside the exported
`readRegistration` and `saveRegistration` Server Actions. Personal activity stays in
`auth/settings-actions.ts`. Key `RegistrationDraft` by user ID above `Protected` so a selection
survives session rotation for the same owner and resets on account replacement.

Apply [owner authorization](08-security.md#application-administration) to all three routes. Use the
[Next.js data flow](#frontend), strict Zod request and response schemas, generated OpenAPI and
TypeScript contracts and `Cache-Control: no-store`. Reject query parameters and unexpected fields.
Use [Problem Details](#validation-and-error-handling) for errors.

| Method | Path                         | HTTP 200 response              |
| ------ | ---------------------------- | ------------------------------ |
| GET    | `/api/v1/admin/about`        | Backend `version` and `commit` |
| GET    | `/api/v1/admin/registration` | Current `registrationMode`     |
| PATCH  | `/api/v1/admin/registration` | Saved `registrationMode`       |

Use [build identification](#build-identification) for the backend values. Next.js supplies its own
frontend commit for the [About page](07-ui-ux.md#administration-about-page). Keep the private
`GET /version` endpoint separate.

For PATCH, require exactly the following structure. Both strings accept only `open` or `disabled` in
M1.5. Treat `original` as the mode the owner reviewed and `value` as the proposed mode.

```json
{
  "registrationMode": { "original": "open", "value": "disabled" }
}
```

Apply the [browser mutation safeguards](08-security.md#csrf-protection). Use one
[Read Committed transaction](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-READ-COMMITTED)
with the existing [application settings](#application-settings), [security events](#security-events)
and [runtime grants](04-configuration.md#postgresql-roles).

1. Lock `application_settings` at `id = 1` with
   [`SELECT ... FOR UPDATE`](https://www.postgresql.org/docs/19/explicit-locking.html#LOCKING-ROWS).
   This coordinates with the [signup lock](08-security.md#registration) taken with `FOR SHARE`. Then
   lock the user and initiating session in [identity lock order](#identity-lock-order).
2. Under all locks, recheck application ownership, completed onboarding, session validity and
   [freshness](08-security.md#recent-authentication). Apply the
   [reauthentication errors](#reauthentication-contracts) before comparing modes.
3. Compare `original` with the locked mode first. If they differ, return
   [HTTP 409](#concurrent-edits) even when `value` already equals the stored mode. Use a fresh
   authorized GET for [conflict resolution](07-ui-ux.md#administration-registration-page).
4. If `original`, `value` and the stored mode all match, return HTTP 200 without writing, changing
   `updated_at` or recording an event.
5. Otherwise update `registration_mode` and `updated_at`. Pass the same
   [Drizzle transaction](https://orm.drizzle.team/docs/transactions) to the event writer. Insert one
   successful `registration_mode_change` with the verified actor, the locked mode as `previousMode`
   and the saved mode as `newMode`. Propagate insertion failures to roll back the change. Return
   success only after commit.

### Workspace settings

Use the [Next.js data flow](#frontend) for initial reads and saves. Require
[workspace authorization](08-security.md#workspace-authorization) and apply the
[validation and error rules](#validation-and-error-handling). Use strict Zod schemas, generated
OpenAPI and TypeScript contracts and `Cache-Control: no-store` throughout.

| Method | Path                          | Purpose                                         |
| ------ | ----------------------------- | ----------------------------------------------- |
| GET    | `/api/v1/workspaces/personal` | Resolve the signed-in user's personal workspace |
| GET    | `/api/v1/workspaces/{slug}`   | Load settings for the specified workspace       |
| PATCH  | `/api/v1/workspaces/{slug}`   | Save changes to the workspace name or time zone |

Reject query parameters and validate the [slug](#workspace-slugs) on both slug routes. Return HTTP
200 with exactly three strings on success, including any concurrent changes to fields left
untouched.

```json
{
  "slug": "ws-a73f19c82d46b051ef9037ac",
  "name": "Personal workspace",
  "timeZone": "Asia/Jerusalem"
}
```

For [PATCH](https://www.rfc-editor.org/rfc/rfc5789.html#section-2), require a JSON object with one
or both of `name` and `timeZone`. Send only changed fields. Each requires exactly two strings,
`original` (the stored value the user edited) and the proposed `value`. After a conflict, use the
newly read value as `original` only for fields the user explicitly resolves. Preserve the originals
of other unsaved edits so the next save still detects intervening changes.

```json
{
  "name": { "original": "Personal workspace", "value": "My projects" },
  "timeZone": { "original": "UTC", "value": "Asia/Jerusalem" }
}
```

Apply [name](#workspace-and-project-names) and [time zone](#workspace-time-zone) validation. Compare
every submitted original with the stored value under the [concurrent edit rules](#concurrent-edits)
before accepting even an unchanged save. Save all changes atomically. If normalization leaves no
changes, return the current representation with HTTP 200 without writing or changing `updated_at`.

- Return 400 for malformed slugs, invalid values, empty updates, incomplete pairs, nulls or
  unexpected fields. Use 401 for missing, expired or revoked sessions and 403 for incomplete
  onboarding or failed [origin or CSRF checks](08-security.md#csrf-protection). Preserve 413, 415
  and 429 for size, media type and rate limits. Use 503 for temporary dependency failures, including
  unavailable session validation.
- Return 404 for a missing or inaccessible workspace addressed by slug. Return 500 if the personal
  lookup confirms the signed-in user's required workspace is missing.
- On a stale original, return 409 with standard Problem Details and top-level `code: "CONFLICT"`.
  Extend `sendProblem()` in `apps/api/src/plugins/errors.ts` to include one `errors` entry per
  conflicting field, such as `{"field":"name","code":"FIELD_CONFLICT"}`. Retrieve current values
  through a fresh authorized read for [field resolution](07-ui-ux.md#workspace-settings). Save
  nothing on validation failure or conflict.

In `apps/web/src/lib/api/client.ts`, preserve only explicitly allowed workspace validation and
conflict field and code pairs. Discard unexpected details.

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
and release preparation. Include authentication tables in the same migration history. Never edit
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

For example, `auth.ts` groups the [authentication tables](#authentication-tables), including the
shared `users` table. Keep task definitions and closely related tables in `tasks.ts`. Follow the
feature names used by the [backend modules](#backend-modules).

### Authentication transactions

Taskimum owns passwordless authentication in the Fastify `auth/` module. Use the existing Drizzle
client and PostgreSQL pool with [service-owned transactions](#shared-transactions) and
[Read Committed](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-READ-COMMITTED). Keep
the final [registration check](08-security.md#registration), user insertion and personal workspace
creation on one connection in one transaction across every public signup path.

Commit OTP consumption independently. A later registration rejection or session failure leaves the
code spent. Keep email delivery and waiting for a code outside transactions.

#### Interrupted authentication

Attempt each authentication transaction once, even on confirmed serialization failure or deadlock.
Never automatically replay a mutation from the browser, CLI, application or database layer. Classify
each transaction independently under the
[cancellation rules](04-configuration.md#database-cancellation).

- **Unsent or rolled back** — A query that never ran says nothing about earlier work. Preserve
  committed steps and accounting. Require a deliberate new action with current authorization.
- **Committed** — Require confirmation of the outer
  [commit](https://github.com/porsager/postgres/blob/v4.3.0/src/index.js). A returned row or
  completed inner operation is insufficient. Preserve changes even if the response is lost.
- **Unknown** — Withhold access, new credentials and recovery codes. Do not compensate, send mail or
  advance the workflow. Missing verification data cannot prove consumption. Require a fresh code
  after uncertain verification. Allow deliberate resend under normal limits only with valid context.

When current state matters, allow at most one immediate read-only query on the primary using a
separate healthy connection from the existing pool. Never reuse a connection in uncertain
transaction state. Skip the check unless acquisition, execution and result processing fit within the
remaining request budget. Respect cancellation throughout. Fail closed if inconclusive.

Use original trusted IDs. Check registration by inserted user and personal workspace, sessions by
session and owner, and identity changes by original account, version and expected changes. Under
[Read Committed](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-READ-COMMITTED),
unchanged data cannot prove rollback while a transaction may still commit. A concurrent change can
also advance `auth_version`. Confirm only what the observed state establishes, such as
[session absence](08-security.md#sign-out). Never release withheld secrets on this evidence alone.

Attempt targeted cleanup only for the exact committed session if credential transmission definitely
never began and the authorized budget allows it. If delivery is uncertain, preserve the session.
HTTP [response completion](https://nodejs.org/api/http.html#event-finish_2) cannot prove receipt.

Recover through a fresh sign-in for an existing registration, validation of the browser's actual
cookie for [session recovery](#browser-session-renewal), or a new authorized regeneration for lost
[recovery codes](#recovery-codes). Restart interrupted identity changes if authorization continuity
is lost. Use no additional persistence, recovery worker or queue.

#### Identity lock order

Use a [consistent order](https://www.postgresql.org/docs/19/explicit-locking.html#LOCKING-DEADLOCKS)
for registration, email changes, recovery, deletion and OTP work. Take only required locks.

1. Lock required [accounting rows](#otp-coordination) for `email` and `recovery_email` in ascending
   byte order of protected identifiers, breaking ties by scope in ASCII order. Include old and new
   addresses on changes. Follow this order even when creating rows. Recheck expected ownership.
2. Lock `ip` and `recovery_ip` rows in the same order or the `owner_cli` row. Then lock the
   verification record. Use this order across scopes for cleanup too.
3. Lock application settings when required, then the user, then required session rows in ascending
   UUID order. For [individual revocation](08-security.md#individual-session-revocation), include
   both the initiating and target sessions in this order.
4. Lock required recovery code records in ascending UUID order. Use the same order for manual
   regeneration, repair, recovery and replacement. Serialize changes to a set under the user lock.

Clear the [registration identifier and deadline](#otp-coordination) on all affected addresses in the
same transaction as any claim or release of email ownership. Preserve rate-limit histories. If the
expected addresses changed, reject the operation without acquiring additional locks out of order.

#### Public registration

After confirmed [OTP consumption](#otp-coordination), lock the existing email accounting row with
`FOR UPDATE`, then apply the [locked mode check](08-security.md#registration) with `FOR SHARE`.
Never recreate a missing row or identifier here. Reject changed ownership or a superseding resend.
Never use a registration code to sign into an existing account.

1. With both locks held, immediately before inserting the user, require
   `registration_verification_id` to match the consumed registration UUID and
   `registration_expires_at > clock_timestamp()`. Enforce the
   [original HTTP deadline](04-configuration.md#fastify-timeouts) throughout. The handoff cannot
   restart or extend that budget. Insert the verified user with the
   [initial name](07-ui-ux.md#display-name), `auth_version = 0` and incomplete onboarding. Use
   [`ON CONFLICT (email) DO NOTHING RETURNING id, auth_version`](https://www.postgresql.org/docs/19/sql-insert.html).
   Require exactly one insertion. Never adopt a conflicting account.
2. Create the [personal workspace](#workspace-ownership), clear both registration fields and commit
   together. Roll back the whole registration on failure. On uncertain commit, withhold access and
   follow the [bounded reconciliation rules](#interrupted-authentication) without replay.
3. After confirmed commit, pass the exact user UUID and initial `auth_version` returned by the
   insert into a separate [session transaction](#session-creation-and-account-wide-revocation).
   Never substitute a version read after registration.

#### Account email update

Use one shared, short Read Committed transaction after the separate
[identity checks](08-security.md#identity-changes) and confirmed OTP consumption. Never hold a
connection while waiting for confirmation, codes or email delivery.

1. Follow the [identity lock order](#identity-lock-order). Lock both addresses, check ownership and
   lock settings when needed to establish the account's role. Lock the original user and verify the
   UUID, original email, `auth_version` and eligibility for the requested operation.
2. For ordinary changes, lock the initiating session and recheck its UUID, owner, validity and
   [freshness](08-security.md#recent-authentication). For regular recovery, lock and revalidate the
   exact original recovery code record and submitted code. After lock waits check the overall
   deadline against PostgreSQL time, the confirmed destination and its availability.
3. Update the original user's email, set `email_verified = true` and clear both registration
   identifiers. Apply [account-wide revocation](#session-creation-and-account-wide-revocation) by
   incrementing `auth_version` with PostgreSQL arithmetic and deleting every session. Replace all
   regular-user codes or invalidate outstanding owner codes under the
   [recovery code policy](08-security.md#regular-user-recovery). Preserve the original user UUID,
   workspace ownership, data and rate-limit histories. Enforce database email uniqueness at the
   write.
4. Commit together. On rollback keep the original account, sessions and saved codes intact. Consumed
   email OTPs stay spent. On uncertain commit withhold replacement codes and reconcile on the
   primary without replay.

### Session creation and account-wide revocation

At issuance, bind each existing-user authentication attempt to the immutable user UUID and
`users.auth_version`. Preserve both through independent OTP consumption. Never substitute a later
version or turn an existing-user attempt into registration.

For each ordinary sign-in, use one short
[Read Committed](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-READ-COMMITTED)
transaction on one connection with the
[five-second lock timeout](04-configuration.md#postgresql-query-and-transaction-timeouts). Lock the
user with `SELECT ... FOR UPDATE`. Once locked, compare the row with the original user UUID,
normalized email and exact `auth_version`. Recheck eligibility before creating or
[replacing](#session-replacement) a session, including the first session after
[registration](#public-registration). Reject a missing account or mismatch.

For creation and replacement, sample PostgreSQL
[`clock_timestamp()`](https://www.postgresql.org/docs/19/functions-datetime.html) once after all
required locks. Use that instant for `created_at`, initial `updated_at`, the initial
[rolling and absolute deadlines](08-security.md#session-lifetime-and-renewal) and
[freshness](08-security.md#recent-authentication). Commit the ordinary session insert and
[ordinary sign-in timestamps](#users) together. Release the cookie only after confirmed commit.
Follow [interrupted authentication](#interrupted-authentication) on rollback, uncertain commit or
lost response. Preserve [registration boundaries](08-security.md#registration).

For sign-out everywhere, account recovery and verified email changes, follow the
[identity lock order](#identity-lock-order). Lock the user before revoking sessions. For sign-out
everywhere, lock and revalidate the initiating session, its owner and both deadlines. Increment
`auth_version` with PostgreSQL arithmetic and delete all the user's sessions in the same transaction
as the account change. Roll back together on failure. Earlier attempts cannot create sessions after
revocation. Individual session revocation, profile edits, sign-in, reauthentication and renewal
leave the version unchanged.

### Guarded account lookup

Distinguish ordinary sign-in, reauthentication, issuance and resend on the server. Keep trusted
identity and operation data private to each invocation. Reject missing, unknown or incompatible
context at lookup and session creation. Never fall back to ordinary sign-in.

During reauthentication, apply the [identity checks](08-security.md#otp-reauthentication) before any
account changes and repeat them under the replacement locks.

### Session replacement

Successful [OTP reauthentication](08-security.md#otp-reauthentication) creates a new session UUID,
token and creation timestamp. Restart the
[session deadlines](08-security.md#session-lifetime-and-renewal) and
[freshness window](08-security.md#recent-authentication) from that authentication. Preserve
unrelated device sessions and their freshness.

Require the same trusted reauthentication context and successful
[guarded account lookup](#guarded-account-lookup) at replacement. Reject additional session creation
in the same context.

Use one short Read Committed Drizzle transaction on one connection with the five-second lock timeout
for session replacement.

1. Lock the original user and then the initiating session with `SELECT ... FOR UPDATE`, following
   the [identity lock order](#identity-lock-order).
2. Reject a missing session. After locking, recheck ownership, the
   [captured user UUID and version](#session-creation-and-account-wide-revocation), verified email
   and both expiry limits using PostgreSQL `clock_timestamp()`.
3. Insert the new session for the same user with a distinct session UUID and token.
4. Delete the initiating session by its UUID and verified user ID with
   [`DELETE ... RETURNING`](https://www.postgresql.org/docs/19/sql-delete.html). Require exactly one
   deletion. Commit both changes together or roll both back, leaving the code spent.

Allow at most one accepted replacement per initiating session. Fastify must confirm exactly one
matching replacement committed before releasing the new cookie. Apply
[interrupted replacement recovery](08-security.md#interrupted-reauthentication) on failure.

### Authentication tables

Use the following nine tables with the [PostgreSQL conventions](05-coding-conventions.md#postgresql)
and all database safeguards.

- [`users`](#users) (shared identity), [`sessions`](#sessions), [`verifications`](#verifications),
  [`otp_limits`](#otp-coordination) and [`recovery_codes`](#recovery-codes).
- [`authentication_key_state`](#authentication-key-state),
  [`application_settings`](#application-settings), [`security_events`](#security-events) and
  [`workspaces`](#workspace-ownership).

#### Users

Use one [display name](07-ui-ux.md#display-name) without requiring separate first and last names.
Follow the [timestamp conventions](05-coding-conventions.md#postgresql).

| Column                    | PostgreSQL definition                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `id`                      | `UUID PRIMARY KEY DEFAULT uuidv7()`                                                    |
| `name`                    | `TEXT NOT NULL`                                                                        |
| `email`                   | `TEXT NOT NULL UNIQUE CHECK (email = lower(email)) CHECK (octet_length(email) <= 254)` |
| `email_verified`          | `BOOLEAN NOT NULL DEFAULT false`                                                       |
| `avatar_url`              | `TEXT DEFAULT NULL`                                                                    |
| `created_at`              | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                                   |
| `updated_at`              | `TIMESTAMPTZ NOT NULL DEFAULT now()`                                                   |
| `onboarding_completed_at` | `TIMESTAMPTZ DEFAULT NULL`                                                             |
| `last_login_at`           | `TIMESTAMPTZ DEFAULT NULL`                                                             |
| `auth_version`            | `BIGINT NOT NULL DEFAULT 0 CHECK (auth_version >= 0)`                                  |

Keep `avatar_url` null for [MVP avatars](07-ui-ux.md#avatars). Reject user-supplied avatar URLs on
the server.

A null `onboarding_completed_at` means onboarding is incomplete. Only the backend may mark
completion. Set `onboarding_completed_at` to PostgreSQL `now()` only while it is null, independently
of the display name. Require [saved-code confirmation](#recovery-code-contracts) for regular users.
Never overwrite or clear it. No index initially.

Only the backend sets `last_login_at`. It starts null and has no index. Only successful ordinary
sign-in updates it together with `users.updated_at`. Reauthentication, renewal, failed sign-in and
ordinary requests leave both unchanged. Profile and email changes update only `updated_at` of these
two timestamps.

Use TypeScript `bigint` for
[authentication versions](#session-creation-and-account-wide-revocation). Never accept client
writes, reset or decrement the version. Use the user primary key for lookup. No additional index or
session-level version column is needed.

#### Sessions

Allow independently verified ordinary sign-ins to create concurrent sessions without a per-user
limit in the MVP. Preserve existing sessions. A single consumed OTP authorizes at most one session
creation or [replacement](#session-replacement). Enforce the
[rolling and absolute deadlines](08-security.md#session-lifetime-and-renewal) in Fastify. Follow the
[session token safeguards](08-security.md#session-token-storage),
[timestamp conventions](05-coding-conventions.md#postgresql) and
[client IP rules](08-security.md#client-ip-handling).

Use the existing Drizzle client for both [renewal modes](#browser-session-renewal).

For `renew`, use a short Read Committed transaction. Lock the authenticated user's session row with
[`SELECT ... FOR UPDATE`](https://www.postgresql.org/docs/19/explicit-locking.html#LOCKING-ROWS)
under the [five-second lock timeout](04-configuration.md#postgresql-query-and-transaction-timeouts).
After acquiring the lock, read
[`clock_timestamp()`](https://www.postgresql.org/docs/19/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT)
and recheck [validity and eligibility](08-security.md#session-lifetime-and-renewal). Keep unrelated
work and external calls outside the transaction.

Only for an actual extension, update `expires_at` and `updated_at` through Drizzle. Preserve the
token and original creation time. Leave redundant requests unchanged. Construct the renewed cookie
only after confirmed commit. If acknowledgement is lost, treat the outcome as unknown, issue no
assumed renewal cookie and [reconcile without replay](#browser-session-renewal).

| Column         | PostgreSQL definition                                                          |
| -------------- | ------------------------------------------------------------------------------ |
| `id`           | `UUID PRIMARY KEY DEFAULT uuidv7()`                                            |
| `user_id`      | `UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`                         |
| `token_digest` | `BYTEA NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32)`                |
| `expires_at`   | `TIMESTAMPTZ NOT NULL`                                                         |
| `ip_address`   | Full sign-in IP when available. See [IP address columns](#ip-address-columns). |
| `created_at`   | `TIMESTAMPTZ NOT NULL`                                                         |
| `updated_at`   | `TIMESTAMPTZ NOT NULL`                                                         |

Map `token_digest` with a typed Drizzle [`customType()`](https://orm.drizzle.team/docs/custom-types)
for PostgreSQL `BYTEA` and Postgres.js binary values. Enforce the
[digest length](https://www.postgresql.org/docs/19/functions-binarystring.html) in PostgreSQL. Use
the digest for credential lookup. Omit it from general session queries and public schemas.

Add two [standard B-tree indexes](05-coding-conventions.md#postgresql) on `sessions`.

| Index                     | Column       | Purpose                           |
| ------------------------- | ------------ | --------------------------------- |
| `sessions_user_id_idx`    | `user_id`    | List and revoke a user's sessions |
| `sessions_expires_at_idx` | `expires_at` | Find expired sessions for cleanup |

Rely on [automatic indexes](https://www.postgresql.org/docs/current/indexes-unique.html) for the
`id` primary key and unique `token_digest`. Add no other indexes initially. Revisit composite
indexes if measured query performance warrants them.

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
allowlisted labels in `sessions` and `security_events`.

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

At M8, finalize the schema and constraints below with external authentication. Each `accounts` row
links a provider identity to a Taskimum user. Omit password storage.
[Password authentication stays disabled](08-security.md#account-lifecycle). Follow the
[provider token policy](08-security.md#oauth-token-storage). Confirm the need for any token columns
before adding them.

| Column        | PostgreSQL definition                                  |
| ------------- | ------------------------------------------------------ |
| `id`          | `UUID PRIMARY KEY DEFAULT uuidv7()`                    |
| `user_id`     | `UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` |
| `account_id`  | `TEXT NOT NULL`                                        |
| `provider_id` | `TEXT NOT NULL`                                        |
| `created_at`  | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |
| `updated_at`  | `TIMESTAMPTZ NOT NULL DEFAULT now()`                   |

Reject empty and whitespace-only `provider_id` and `account_id` values in PostgreSQL. Only the
backend may set these identifiers. Match `provider_id` exactly to the configured provider. Preserve
the stable `account_id` from the verified provider response, including case. For GitHub, use the
[durable user ID](https://docs.github.com/en/rest/users/users#get-a-user-using-their-id) because
usernames can change. Validate format and length against each provider’s requirements without
imposing a shared maximum.

If provider tokens are required, restrict writes to the backend. Reject empty `access_token`,
`refresh_token` and `id_token` values. Preserve token contents exactly and apply documented provider
limits without assuming a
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

#### Recovery codes

Use `recovery_codes` for the current set of
[regular user codes](08-security.md#regular-user-recovery).

| Column        | PostgreSQL definition                                   |
| ------------- | ------------------------------------------------------- |
| `id`          | `UUID PRIMARY KEY DEFAULT uuidv7()`                     |
| `user_id`     | `UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`  |
| `slot`        | `SMALLINT NOT NULL CHECK (slot BETWEEN 1 AND 10)`       |
| `code_digest` | `BYTEA NOT NULL CHECK (octet_length(code_digest) = 32)` |
| `created_at`  | `TIMESTAMPTZ NOT NULL DEFAULT now()`                    |

Enforce `UNIQUE (user_id, slot)` and `UNIQUE (user_id, code_digest)`. Use the
[typed binary mapping](#sessions) and only the primary and unique indexes. Keep no historical
records or consumption timestamps.

The schema limits the number of rows. Fastify must establish completeness for each regular user.

- **Unissued** — No records and incomplete onboarding. Permit initial issuance only in this state.
- **Complete** — Exactly 10 valid, distinct records for the user, one per slot. Permit confirmation
  or regeneration. Repeated onboarding must never overwrite the set.
- **Inconsistent** — Any partial, malformed or inconsistent set, including zero records after
  onboarding. Fail closed and emit a sanitized operational warning. Never repair through initial
  issuance. Only [authorized repair](08-security.md#recovery-code-repair) may restore the set.

Classify only after a successful read. A timeout, failed read or unavailable database leaves the
state unknown. Reject the operation without authorizing repair.

Serialize changes and confirmation under the user lock. Follow the
[identity lock order](#identity-lock-order) for settings when required, user, initiating session and
recovery rows in ascending UUID order. Use a short `READ COMMITTED` transaction with a five-second
lock timeout. After lock waits recheck account, role, session, applicable
[freshness](08-security.md#recent-authentication), set state and
[version](#recovery-code-contracts).

For replacement, delete the previous set and insert all 10 new verifiers in the same transaction.
Use fresh immutable record UUIDs every time so attempts tied to old records fail. For issuance and
replacement verify all 10 distinct records before commit. Roll back the whole change on insertion or
validation failure. Follow [interrupted authentication](#interrupted-authentication). Never release
codes on uncertain commit, replay a write or regenerate automatically.

#### Verifications

Keep one `verifications` row per
[destination and OTP purpose](08-security.md#verification-identifiers). Use explicit columns and one
internal TypeScript discriminated union keyed by `kind`.

| Column                     | PostgreSQL definition                                                 |
| -------------------------- | --------------------------------------------------------------------- |
| `id`                       | `UUID PRIMARY KEY DEFAULT uuidv7()`                                   |
| `identifier`               | `TEXT NOT NULL UNIQUE`                                                |
| `code_digest`              | `BYTEA NOT NULL CHECK (octet_length(code_digest) = 32)`               |
| `kind`                     | `TEXT NOT NULL`                                                       |
| `user_id`                  | `UUID NULL`                                                           |
| `auth_version`             | `BIGINT NULL CHECK (auth_version >= 0)`                               |
| `initiating_session_id`    | `UUID NULL`                                                           |
| `recovery_code_id`         | `UUID NULL`                                                           |
| `address_change_digest`    | `BYTEA NULL CHECK (octet_length(address_change_digest) = 32)`         |
| `authorization_expires_at` | `TIMESTAMPTZ NULL`                                                    |
| `failed_attempts`          | `SMALLINT NOT NULL DEFAULT 0 CHECK (failed_attempts BETWEEN 0 AND 3)` |
| `expires_at`               | `TIMESTAMPTZ NOT NULL`                                                |
| `created_at`               | `TIMESTAMPTZ NOT NULL`                                                |
| `updated_at`               | `TIMESTAMPTZ NOT NULL`                                                |

Enforce these six kinds and the full matrix in PostgreSQL and the authentication service. “User”
requires both `user_id` and `auth_version`. Each “Yes” requires a value and each dash requires SQL
`NULL`. Use explicit null tests because a
[nullable check expression](https://www.postgresql.org/docs/19/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS)
can pass without evaluating to true.

| Kind                   | User | Initiating session | Recovery code | Address change digest | Authorization deadline |
| ---------------------- | ---- | ------------------ | ------------- | --------------------- | ---------------------- |
| `registration`         | —    | —                  | —             | —                     | —                      |
| `sign-in`              | Yes  | —                  | —             | —                     | —                      |
| `email-change-current` | Yes  | Yes                | —             | Yes                   | Yes                    |
| `email-change-new`     | Yes  | Yes                | —             | Yes                   | Yes                    |
| `account-recovery`     | Yes  | —                  | Yes           | Yes                   | Yes                    |
| `owner-recovery`       | Yes  | —                  | —             | Yes                   | Yes                    |

Treat the three captured UUID references as immutable snapshots without foreign keys. Limit this
exception to verification snapshots. Before subsequent steps and resends, and again under the
[final locks](#identity-lock-order), verify the original account and version, the initiating
session's ownership, validity and freshness, and the original recovery record's availability and
ownership as applicable. Never substitute a new record. Reject stale or mixed contexts generically.

Require exactly 64 lowercase ASCII hexadecimal characters for `identifier`. Use the
[typed binary mapping](#sessions) for both digests. Preserve request size limits. Use only the
primary key, unique identifier index and `verifications_expires_at_idx` on `(expires_at)` for
[cleanup](08-security.md#scheduled-cleanup). Measure before adding indexes.

For each issuance, including replacement, sample PostgreSQL
[`clock_timestamp()`](https://www.postgresql.org/docs/19/functions-datetime.html) once after lock
waits for both timestamps and the OTP deadline calculation. Preserve creation time within each
record. Use the actual database clock for updates. Require all supplied timestamps to be finite and
enforce these database checks.

- `updated_at >= created_at`
- `expires_at > created_at`
- `expires_at <= created_at + INTERVAL '300 seconds'`
- `expires_at <= authorization_expires_at` for identity changes

The service enforces the [original authorization deadline](08-security.md#identity-changes).
Replacement resets the record creation time, so it cannot establish the original 900-second limit.

### Authentication email delivery

For browser OTP issuance, validate the request, origin and trusted IP, then reserve one of the
[process-local SMTP slots](04-configuration.md#email-configuration) before account-dependent work.
With no capacity, return the same HTTP 503 for all accounts before issuance or accounting writes.
Reserve HTTP 429 for rate limits. Preserve
[consistent public timing](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
and capacity behavior for suppressed requests, including under sustained load.

Start eligible delivery only after confirmed commit and release of the database connection. Return
the same generic [HTTP 202](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.3) for admitted
issuance and suppressed delivery without waiting for SMTP. Never promise inbox delivery. Use one
tracked operation per message. Handle every promise rejection.

Apply the same reservation period to eligible and suppressed browser requests. Measure it with a
monotonic clock, independently of the actual send deadline. Never send artificial messages.

| Outcome                                                           | Slot handling                                                                                                        |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Confirmed accounting commit                                       | Hold for the full period from confirmation, including suppression, early success, rejection, failure or cancellation |
| Uncertain issuance commit                                         | Start the same full period when uncertainty is established. Suppress delivery                                        |
| Confirmed rate limit, rollback or exit before any possible commit | Release immediately                                                                                                  |
| Delivery still active at expiry                                   | Release only after settlement                                                                                        |
| Shutdown                                                          | Discard inactive holds immediately. Drain or cancel active work                                                      |

Release each slot exactly once. Recheck elapsed time on admission because
[timer callbacks](https://nodejs.org/api/timers.html) can run late. Inactive timers must not keep
the process alive. Retain only timing and occupancy for empty holds. Release message data, addresses
and codes as soon as delivery no longer needs them. Never retain a Fastify request, reply or
database connection while waiting for expiry.

This provisional policy allows at most 15 sustained admissions per minute per API process before
processing overhead. Bursts can exhaust capacity even with healthy SMTP. Late settlement can still
affect subsequent admission. Measure these effects under
[DEF-027](deferred-decisions.md#deferred-decisions) before changing concurrency or deadlines.

For [identity changes](08-security.md#identity-changes), attempt each notification separately after
confirmed commit, subject to available send capacity. If capacity is unavailable, record
`not_attempted` operationally and emit a sanitized warning. Never undo a committed change, report it
as failed or retry automatically. This applies to regular recovery, email changes and owner
recovery. The owner CLI runs separately with its own
[installation accounting](08-security.md#otp-rate-limits) and delivery deadline. The uniform hold
applies to browser OTP issuance only.

Stop admission on shutdown. Drain active sends within their original deadlines and cancel remaining
work when necessary, including during emergency maintenance. A process crash can lose a pending
email. Keep committed state and accounting. Allow deliberate resend under
[normal limits](08-security.md#otp-rate-limits). Use no waiting queue, persistent queue or
[automatic retries](https://www.rfc-editor.org/rfc/rfc5321.html#section-4.5.3.2.6).

Keep these operational outcomes separate from security event outcomes. Store no new columns.

| Outcome         | Evidence                                                                             |
| --------------- | ------------------------------------------------------------------------------------ |
| `accepted`      | SMTP server confirmed acceptance for the intended recipient                          |
| `rejected`      | Explicit SMTP refusal                                                                |
| `failed`        | Confirmed failure before acceptance was possible, including DNS or TLS setup failure |
| `unconfirmed`   | Acceptance remains uncertain, including a lost final acknowledgement                 |
| `not_attempted` | Delivery never started                                                               |

### OTP coordination

Share `otp_limits` across processes independently of verification records.

| Column                         | PostgreSQL definition                                  |
| ------------------------------ | ------------------------------------------------------ |
| `id`                           | `UUID PRIMARY KEY DEFAULT uuidv7()`                    |
| `scope`                        | `TEXT NOT NULL`                                        |
| `identifier`                   | `BYTEA NOT NULL CHECK (octet_length(identifier) = 32)` |
| `request_times`                | `TIMESTAMPTZ[] NOT NULL DEFAULT '{}'`                  |
| `failure_times`                | `TIMESTAMPTZ[] NOT NULL DEFAULT '{}'`                  |
| `registration_verification_id` | `UUID NULL`                                            |
| `registration_expires_at`      | `TIMESTAMPTZ NULL`                                     |

Use only the primary key and `UNIQUE (scope, identifier)` with their
[automatic indexes](https://www.postgresql.org/docs/19/indexes-unique.html). Reassess extra
timestamps or cleanup indexes only with measured need.

Store the raw HMAC-SHA-256 digest using
[`OTP_RATE_LIMIT_SECRET`](04-configuration.md#otp-secret-rotation) over the UTF-8 bytes of
`JSON.stringify(["taskimum.otp-limit.v1", scope, subject])`. Use the
[canonical subject for each scope](08-security.md#otp-rate-limits). Never store raw addresses, IPs
or credentials here. Keep identifiers out of logs, public responses and security event metadata.

Enforce the registration pair with a
[PostgreSQL constraint](https://www.postgresql.org/docs/19/ddl-constraints.html#DDL-CONSTRAINTS-CHECK-CONSTRAINTS).
For existing rows, follow the
[migration rules](10-development-workflow.md#registration-deadline-migration).

```sql
CHECK (
  (registration_verification_id IS NULL AND registration_expires_at IS NULL)
  OR (scope = 'email' AND registration_verification_id IS NOT NULL
      AND registration_expires_at IS NOT NULL)
)
```

Omit a foreign key because consumption deletes the verification before
[registration](#public-registration). Keep the pair private. It cannot authorize signup by itself.

- Under the address lock, store the registration verification UUID and its exact `expires_at` on
  issuance. Replace both on an accepted registration resend.
- Only successful consumption of a valid registration OTP for an eligible signup starts the handoff.
  Sample [`clock_timestamp()`](https://www.postgresql.org/docs/19/functions-datetime.html) at
  consumption. Keep the matching UUID and set `registration_expires_at` to that instant plus
  `interval '45 seconds'` in the same transaction. Roll back both writes on a database failure. The
  handoff never extends OTP validity. A spent code for a rejected signup grants no handoff.
- Otherwise preserve or clear both fields together. Unrelated authentication activity must never
  extend the deadline. Clear both on invalidation, including
  [rate-limit key rotation](04-configuration.md#otp-secret-rotation). Use the stored deadline for
  [cleanup](08-security.md#scheduled-cleanup).

Enforce the five [scopes and history limits](08-security.md#otp-rate-limits) with database checks on
both arrays. Use [`cardinality()`](https://www.postgresql.org/docs/19/functions-array.html) because
[declared sizes](https://www.postgresql.org/docs/19/arrays.html) are not enforced. Accept empty
arrays. For nonempty arrays, use a
[`CASE` guard](https://www.postgresql.org/docs/19/functions-conditional.html) to reject dimensions
other than one or a lower bound other than one before using `array_position()` to reject SQL `NULL`,
positive infinity and negative infinity. Preserve duplicate timestamps.

Use one short [Read Committed transaction](#authentication-transactions) on one connection per
issuance or verification, with the five-second lock timeout. Apply the
[identity lock order](#identity-lock-order) to both operations and cleanup. For each required
accounting row in issuance or verification, use a small
[parameterized Drizzle statement](https://orm.drizzle.team/docs/sql) with PostgreSQL 19
[`ON CONFLICT ... DO SELECT FOR UPDATE`](https://www.postgresql.org/docs/19/sql-insert.html#SQL-ON-CONFLICT).
Specify the scope and identifier conflict target, require `RETURNING` and check for exactly one row.
Lock existing verifications with `FOR UPDATE`. Evaluate [limits](08-security.md#otp-rate-limits) and
deadlines after lock waits.

- **Issuance** — After [admission](#authentication-email-delivery) and limit checks, determine the
  current account and [eligibility for the requested intent](08-security.md#registration) under the
  address lock. For an eligible request, obtain a fresh PostgreSQL
  [`uuidv7()`](https://www.postgresql.org/docs/19/functions-uuid.html) before computing the
  [digest](08-security.md#otp-verification-input). For replacement, delete the locked verification
  and insert the fresh row atomically. Insert the exact generated ID. Never populate verification
  fields from client-supplied IDs. Set the deadline from PostgreSQL time and commit both request
  histories with the replacement. Release the connection before SMTP. Delivery failure leaves the
  committed code and accounting in place.
- **Suppression** — In one transaction charge the same address and IP histories, apply the cooldown,
  remove the superseded verification and clear both registration fields. Preserve address failures.
  Create no replacement, send no email and retain the same reservation and 202 response. Rejected or
  rolled-back resends preserve the preceding verification.
- **Verification** — Preserve the original identity and version. Commit chargeable failures as
  ordinary rejection results. [Rolling back](https://orm.drizzle.team/docs/transactions) would
  discard the increments. After a match, require exactly one `DELETE ... RETURNING` by the locked
  UUID with attempts remaining and `clock_timestamp() < expires_at`. Treat expiry during comparison
  as an expired submission. Require confirmed consumption commit before account or session
  mutations.
- **Interruption** — Roll back all changes together on failure. A rollback adds no charge and
  preserves earlier accounting. On uncertain commit, fail closed without sending mail, granting
  access, compensating writes or [automatic replay](#transaction-retries).

Apply rotation, suppression and rollback rules across intents and shared reauthentication codes.
Changing the interface alone never changes server state or resets any budget.

For ordinary authentication, match submitted `sign-in` only to stored kind `sign-in` and `register`
only to `registration`. Never reinterpret a verification. A valid code consumed with mismatched
intent stays spent. Return the generic rejection without charging an incorrect attempt or creating a
user, workspace or session. Preserve incorrect-code accounting for wrong codes.

After confirmed matching consumption, construct a server-only TypeScript discriminated union. Both
variants carry the normalized email. The `sign-in` variant carries the original user UUID and exact
`bigint` authentication version. The `registration` variant carries the consumed verification UUID.
Keep the result in this invocation only. Never serialize, log, persist or exchange it for a
temporary browser credential. Require the final locked
[identity and session checks](#session-creation-and-account-wide-revocation) and, for registration,
the [registration transaction](#public-registration) before granting access. Later failures leave
the code spent.

### Security events

Use a separate PostgreSQL `security_events` table with the following provisional schema. Validate
each event in the backend and enforce essential constraints in PostgreSQL. Let PostgreSQL generate
`id` and `created_at`. Enforce the
[approved event types and outcomes](08-security.md#security-event-types-and-outcomes) in the backend
and with PostgreSQL `CHECK` constraints. Include a
[multi-column check](https://www.postgresql.org/docs/19/ddl-constraints.html) allowing `unconfirmed`
only for `sign_out`. Use the existing columns and indexes. Use allowed values without separate
length limits for fixed lists. Insert each event once. Never update its contents or add an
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

For [personal security activity](#personal-security-activity), bind the authenticated user's UUID as
`$1` and the configured `retentionDays` as `$2`. Apply both filters before selecting the
[latest 10 events](https://www.postgresql.org/docs/19/queries-limit.html) without pagination.

```sql
WHERE user_id = $1
  AND created_at > statement_timestamp() - $2 * interval '24 hours'
ORDER BY created_at DESC, id DESC
LIMIT 10
```

Use
[statement start time and 24-hour intervals](https://www.postgresql.org/docs/19/functions-datetime.html)
so an event at the cutoff is already excluded, including across daylight saving changes. Keep the
existing [index order](https://www.postgresql.org/docs/19/indexes-ordering.html). PostgreSQL may
need to sort equal timestamps by ID. Measure the query during database integration testing.

### Authentication key state

Explicitly initialize the separate `authentication_key_state` singleton before first owner setup.
Only [authorized administrative operations](04-configuration.md#postgresql-roles) may initialize or
update it. Store no keys, previous fingerprints or history.

| Column                   | PostgreSQL definition                                       |
| ------------------------ | ----------------------------------------------------------- |
| `id`                     | `SMALLINT PRIMARY KEY CHECK (id = 1)`                       |
| `key_fingerprint`        | `BYTEA NOT NULL CHECK (octet_length(key_fingerprint) = 32)` |
| `maintenance_started_at` | `TIMESTAMPTZ NULL`                                          |
| `updated_at`             | `TIMESTAMPTZ NOT NULL`                                      |

Compute the fingerprint locally as SHA-256 of the ASCII label `taskimum.auth-keys.v1`, one zero
byte, the 32 decoded bytes of `OTP_HMAC_SECRET`, then the 32 decoded bytes of
`OTP_RATE_LIMIT_SECRET`. Pass only the fingerprint to PostgreSQL. Never log keys or fingerprints.
Set `updated_at` from PostgreSQL on initialization and changes.

At every API and owner CLI startup, compare the effective fingerprint with the primary. Reject
missing or malformed state, a mismatch or any non-null maintenance timestamp. Never initialize or
repair state at ordinary startup. Follow the
[maintenance procedure](04-configuration.md#otp-secret-rotation).

### Application settings

Keep exactly one `application_settings` row per initialized installation. Apply the
[PostgreSQL timestamp conventions](05-coding-conventions.md#postgresql). Enforce at most one row in
PostgreSQL. Keep installation ownership separate from authentication and workspace permissions.

Initialize settings with one
[parameterized Drizzle SQL statement](https://orm.drizzle.team/docs/sql) on the setup transaction.
List only `owner_user_id` and `registration_mode` in the
[`INSERT`](https://www.postgresql.org/docs/19/sql-insert.html). The
[ordinary builder](https://github.com/drizzle-team/drizzle-orm/blob/0.45.4/drizzle-orm/src/pg-core/dialect.ts#L486-L542)
can name defaulted columns outside the [runtime grants](04-configuration.md#postgresql-roles).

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

### Workspace slugs

Store `workspaces.slug TEXT NOT NULL UNIQUE`. Generate 96 random bits with
[`crypto.randomBytes(12)`](https://nodejs.org/api/crypto.html#cryptorandombytessize-callback) and
prefix the lowercase hexadecimal encoding with `ws-`. Enforce 27 characters and `^ws-[0-9a-f]{24}$`
in PostgreSQL. Use the unique index alone for lookup. Allow clients to reference an existing slug
only. Never let them choose it at creation, edit it or regenerate it. Check ownership independently
of [routing](07-ui-ux.md#routing).

On collision, roll back the entire registration or initial owner setup transaction and emit a
sanitized warning. Keep consumed codes spent. Require a fresh user attempt or deliberate startup
restart under the [interruption policy](#interrupted-authentication).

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
[`Intl`](https://tc39.es/ecma402/). Accept `UTC` and supported named IANA identifiers, including
names containing signs such as `Etc/GMT+2`. Reject standalone numeric offsets such as `+02:00`,
`+0200` and `+02` even when
[`Intl.DateTimeFormat`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat)
accepts them.

### Workspace ownership

Every personal or shared workspace has exactly one owner. Store ownership exclusively in
`workspaces.owner_user_id` using
`owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT`. This
[foreign key](https://www.postgresql.org/docs/current/ddl-constraints.html) blocks deletion of a
user while they own any workspace.

For the MVP, add
[`UNIQUE (owner_user_id)`](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-UNIQUE-CONSTRAINTS)
to `workspaces`. This prevents a second workspace for the same account, including during concurrent
requests. For both [registration](#public-registration) and
[initial owner setup](08-security.md#initial-application-owner), `auth/` creates the user and passes
the [same transaction](#shared-transactions) to one creation operation exported by
`workspaces/index.ts`. The [workspace module](#backend-modules) applies the
[personal workspace defaults](06-product-requirements.md#workspaces-and-projects), generates the
[slug](#workspace-slugs) and manages ownership and settings.

At startup, [inject](#dependency-injection) only the authentication operations `workspaces/` needs
to validate requests and recheck identity within an existing transaction. Keep
[module imports](#cross-module-communication) one-way from `auth/` to `workspaces/index.ts`.

Resolve the personal workspace in Fastify by the authenticated user's UUID when a workspace is
needed, including on All projects. Keep workspace data out of session responses. The session's
`user.owner` flag indicates [application ownership](08-security.md#application-administration) only.

If a signed-in user's personal workspace is missing, block workspace operations, tell the user the
workspace is unavailable and log a sanitized warning. Never recreate the workspace automatically or
invalidate an otherwise valid session. Keep account security settings and sign-out available. The
[startup checks](08-security.md#initial-application-owner) still apply to the initial owner.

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

On `projects`, use `status project_status NOT NULL DEFAULT 'active'`. Define the
[PostgreSQL enum](https://www.postgresql.org/docs/current/datatype-enum.html) `project_status` with
`active`, `on_hold`, `completed` and `canceled`. Track archiving separately with
[`archived_at`](#project-timestamps).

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

On `tasks`, use `type task_type NOT NULL DEFAULT 'general'` with the PostgreSQL enum `task_type`.
Map the [fixed task types](06-product-requirements.md#task-model) to `general`, `feature`, `bug`,
`improvement`, `research`, `documentation`, `maintenance`, `refactoring`, `testing`, `security`,
`design` and `infrastructure`.

### Task status

On `tasks`, use `status task_status NOT NULL DEFAULT 'backlog'` with the PostgreSQL enum
`task_status`. Map the [task statuses](06-product-requirements.md#task-model) to `backlog`, `todo`,
`in_progress`, `in_review`, `done` and `canceled`. Track archiving separately in `archived_at`.

### Task priority

On `tasks`, use `priority task_priority NOT NULL DEFAULT 'none'` with the PostgreSQL enum
`task_priority`. Map the [task priorities](06-product-requirements.md#task-model) to `urgent`,
`high`, `medium`, `low` and `none`. Use `none` in storage and API responses when no priority is
assigned.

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
PostgreSQL enum accepts exactly `created`, `updated`, `archived` and `restored`. Group field and
association edits under `updated` with details in `changes`. Reserve new event types for distinct
operations.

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
`rejected` in the PostgreSQL enum `idea_status`.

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
`completed` and `canceled` in the PostgreSQL enum `milestone_status`.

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

- Timestamps represent instants. Send ISO 8601 timestamps in UTC with a trailing `Z`. Display them
  in the user’s local time zone except for
  [sessions and security activity](07-ui-ux.md#personal-security-activity), which use UTC.
- Calendar dates represent days. Return PostgreSQL `DATE` values as `YYYY-MM-DD` strings. Preserve
  that format across the API. Display the same calendar day in every time zone, including for due
  dates.
