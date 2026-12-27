# Testing strategy

## Accessibility

Require manual accessibility checks and keyboard navigation testing alongside
[Biome accessibility linting](05-coding-conventions.md#accessibility-linting). For the WCAG 2.2 AA
target, check that people can complete workflows with the keyboard, follow visible focus and operate
controls without getting trapped. Passing lint alone cannot establish conformance.

## UX reviews

Use Playwright and the existing browser tools to walk through complete user journeys on desktop and
mobile. Use disposable test data. Capture screenshots of key steps without credentials, sign-in
codes or personal information. These manual captures leave the
[automated diagnostics policy](#playwright-diagnostics-and-reports) unchanged.

Check navigation, labels, validation, error recovery and unnecessary steps. Perform the
[accessibility checks](#accessibility) alongside visual review. Explain findings in plain English,
identify the affected step and describe the impact. State what could not be verified. Obtain
approval before material design changes.

### Authentication form regressions

Use [private diagnostics](#playwright-diagnostics-and-reports) and disposable accounts. Run the
critical recovery and interrupted verification cases in Chromium, Firefox and WebKit. Confirm each
project actually runs them even where shared inbox tests are excluded. The four projects can exhaust
the shared [loopback OTP allowance](08-security.md#otp-rate-limits). Check the full run before
adding requests. For repair reauthentication, issue the OTP through the disposable fixture with its
own test IP. Simulate only the send acknowledgement and exercise real verification and session
rotation.

- Test delayed success, rejection and interruption across the
  [authentication forms](07-ui-ux.md#authentication-forms). Attempt edits, duplicate submissions,
  resends and intent changes while pending. Verify a single submission and no lost drafts or stale
  overwrites, including display-name saves during onboarding and profile editing. Check cancellation
  and session reconciliation during reauthentication.
- For recovery and email changes, attempt to change the destination during issuance. Verify the
  displayed address, resend and confirmation match the submitted normalized addresses. Check that
  step changes clear credentials and recovery requires deliberate saved-code re-entry.
- Replace the initiating session through reauthentication during an email change. Verify a
  deliberate restart is required. Cancel reauthentication and verify the change never resumes
  automatically. Check the exact owner warning omits recovery codes.
- In sign-in, registration, recovery, email change and reauthentication, edit an invalid OTP. Verify
  its field error clears while applicable send and verification limits remain in force. Cover local
  validation and server rejection. Retain an invalid current-email code for editing, clear
  credentials at the existing workflow transitions and keep recovery failures generic.
- Resume incomplete onboarding with an existing code set and a session requiring reauthentication.
  Use a disposable fixture and the existing OTP budget. After verification, require explicit
  replacement confirmation with Cancel focused. Cancel and verify the recovery step remains active
  after the review target clears, with no automatic replacement or return to the name step.
- Test that reading `useCompletion` without a provider throws immediately, a provider supplies its
  callback and `useRecoveryReview` remains optional.
- Interrupt the initial recovery request and final confirmation separately. The first must retain
  the addresses on the details step, clear the saved code and respect the cooldown before a manual
  retry. The second must replace the form with the
  [reconciliation actions](07-ui-ux.md#recovery-completion). Verify neither interruption replays the
  request.
- Interrupt the final authenticated email change. Verify that the replacement card focuses its
  heading, updates an initially empty status region with one warning, offers both reconciliation
  actions and never automatically retries.
- Put the replacement address on cooldown. Verify that the API consumes the current code before
  returning HTTP 429 and accepts a fresh proof after the cooldown. In the browser, cover both
  throttling and response loss between proofs. Check the original deadlines, preserved destination,
  explicit resend to the current address and empty input before entering the fresh code.
- Interrupt final verification for both sign-in and registration. Compare the general status DOM
  element before and after the transition by identity. Check one warning, no active form or resend
  countdown and focus on the outcome heading. Press Enter there and verify zero requests and an
  unchanged warning. Test Enter and Space separately on **Check session**. Each must start one
  deliberate session check without submitting credentials or requesting a code.
- After HTTP 429, enter a malformed OTP and press Enter. Verify no additional request and no change
  to the warning or original deadline. Check immediately before and at expiry, including overlapping
  resend and verification deadlines. Verify no automatic retry and allow verification during a
  resend-only cooldown. Change email without editing the address, switch between registration and
  sign-in and return to a previously limited address with different casing. Verify that deadlines
  follow each address and the live warning stays constant as the countdown changes.
- Check email and display-name error associations and clear stale errors or save confirmations on
  edit. Preserve applicable service errors. Verify each warning or ordinary message appears in one
  live region. Check actual announcements separately with a screen reader.

## Test runner and methodology

Use Playwright Test as the sole MVP runner for unit, API, integration and browser tests. Use Fastify
`app.inject()` and real PostgreSQL in an isolated disposable database. Keep Playwright CLI for
agent-driven browser verification separate from automated tests. Reassess the single-runner choice
after MVP or sooner if it impedes testing.

Practice pragmatic TDD. Prefer tests first for business logic, permissions, APIs and regressions.
Test observable behavior. Allow exploration for visual work and CSS. See
[test locations](03-architecture.md#file-locations).

### React component testing

Initially test application logic with unit tests and UI behavior through browser E2E tests. Reserve
colocated `.test.tsx` files for future isolated React component tests. Keep them out of the
server-free `unit` project, which discovers `.test.ts` files only.

### Playwright projects

Set explicit
[`testDir` and `testMatch`](https://playwright.dev/docs/api/class-testproject#test-project-test-match)
per project using the [test filenames](05-coding-conventions.md#playwright) and
[locations](03-architecture.md#file-locations). Scope unit discovery to source directories, API
integration discovery to the integration directory and browser E2E discovery to the E2E directory.
Exclude fixture files from discovery.

Define the [Playwright projects](https://playwright.dev/docs/test-projects) in two root configs. Use
`playwright.config.ts` for unit and API tests and `playwright.e2e.config.ts` for browsers. Use
`--project=<name>` to select a project within its config.

| Project         | Coverage                         | Schedule        |
| --------------- | -------------------------------- | --------------- |
| `unit`          | Isolated unit tests              | Application CI  |
| `api`           | Fastify and database integration | Integration CI  |
| `chromium`      | Browser end-to-end workflows     | Browser CI      |
| `firefox`       | Firefox compatibility            | Before releases |
| `webkit`        | WebKit compatibility             | Before releases |
| `mobile-chrome` | Pixel 7 emulation in Chromium    | Before releases |

Follow the [CI change rules](10-development-workflow.md#main-ci-jobs) for each project.

### Local test runs

Run `pnpm test:unit` from the repository root without a database or servers. The
[API and browser commands](../../package.json) start Playwright directly. Provision a
[disposable PostgreSQL 19 instance](../development/postgresql.md#disposable-test-setup) before each
run and clean it up even if the suite fails.

1. Run `pnpm test:api` on the first instance. The tests create users and application settings.
2. Repeat setup for `pnpm test:e2e` on a **different fresh instance**.
   [Browser setup](../../apps/api/tests/integration/prepare-browser.ts) requires empty `users` and
   `application_settings` tables and creates the synthetic owner before Fastify starts.

Run the suites one at a time because they share the same
[Mailpit ports](10-development-workflow.md#local-environment). Check that no tests were skipped.

### Browser support

Target [Astryx Tier 1](https://astryx.atmeta.com/docs/browser-support) for full support. Treat older
browsers as best effort. Start without polyfills. Use feature detection for compatibility decisions,
particularly for CSS `light-dark()`, the Popover API and CSS anchor positioning.

Run Chromium on applicable PRs and all four browser projects before releases. Record the browser
versions tested. [Device emulation](https://playwright.dev/docs/emulation) and bundled engines alone
cannot verify every supported browser version or how a phone’s on-screen keyboard behaves.

Before releases, test on available phones, covering iOS Safari and Android Chrome for public
releases. In portrait and landscape, open forms, dialogs, menus and popovers. With the on-screen
keyboard open, check focused fields, scrolling, submit and cancel actions. Check focus restoration
after dismissal. Report any missing coverage. Reassess browser support before the first public
release and before expanding it, using actual usage and compatibility issues.

Once a Raspberry Pi deployment is available, test workspace settings on an iPhone in Safari. With an
unsaved edit, try Back, Forward and a jump across several history entries. Dismiss the warning and
check that the draft, URL and history position are preserved. Repeat and accept the warning to
confirm navigation reaches the chosen destination.

### Browser test defaults

Follow the [Playwright coding conventions](05-coding-conventions.md#playwright) for element
selection, assertions and test independence.

Apply these [Playwright options](https://playwright.dev/docs/test-use-options) only to browser
tests.

| Setting             | Value                                                                              |
| ------------------- | ---------------------------------------------------------------------------------- |
| `headless`          | `true`                                                                             |
| `locale`            | `"en-US"`                                                                          |
| `timezoneId`        | `"UTC"`                                                                            |
| `colorScheme`       | `"light"`                                                                          |
| `ignoreHTTPSErrors` | `false`                                                                            |
| `javaScriptEnabled` | `true`                                                                             |
| `acceptDownloads`   | `true`                                                                             |
| `permissions`       | No permissions granted by default                                                  |
| Desktop `viewport`  | `1280 × 720`                                                                       |
| Mobile `viewport`   | Inherit from the [Playwright device preset](https://playwright.dev/docs/emulation) |

Add dedicated tests for dark mode, responsive layouts, multiple time zones and daylight saving
transitions. Verify [task due dates](03-architecture.md#task-due-dates) default to null and can be
cleared. Round-trip past, current and future dates as `YYYY-MM-DD` across time zones without
shifting the day. Reject invalid calendar dates and timestamps. Test
[overdue tasks](06-product-requirements.md#overdue-tasks) immediately before and at workspace
midnight with different browser and server time zones. Check filters and overview counts after a
workspace time zone change and cover all exclusions.

### Browser test servers

Share a top-level server pair across all projects in `playwright.e2e.config.ts`.
[Project-level servers](https://playwright.dev/docs/api/class-testproject#test-project-web-server)
compete for the same ports when multiple projects run. In UI mode and VS Code, select only the
configuration needed for the run. VS Code can keep the browser test servers running between runs.
Use **Run global teardown** in the Playwright sidebar to free the ports before another
[local test run](#local-test-runs).

Use Playwright’s [`webServer`](https://playwright.dev/docs/test-webserver) to start and stop both
application servers automatically for browser tests only. Use `reuseExistingServer: false` for both
and the [configured startup timeout](#playwright-timeouts-and-retries) for each. Set `E2E_WEB_PORT`
and `E2E_API_PORT` in the invoking environment to override the distinct ports. Run `next build` and
`next start` with
[`NODE_ENV=test`](https://nextjs.org/docs/app/guides/environment-variables#test-environment-variables)
to skip `.env.local`. Keep production HTTPS validation unchanged. Fastify uses the
[test role](04-configuration.md#test-database-configuration) and probes `/health/ready`.

| E2E service                                                          | Default address                       |
| -------------------------------------------------------------------- | ------------------------------------- |
| Next.js browser origin (`use.baseURL` and both apps’ test `APP_URL`) | `http://test.taskimum.localhost:3100` |
| Next.js production build readiness (`webServer.url`)                 | `http://127.0.0.1:3100`               |
| Fastify                                                              | `http://127.0.0.1:8100`               |

Verify readiness over `127.0.0.1` and navigation through the browser hostname on each supported
browser. Check cookie isolation and trusted origins with real sign-in and sign-out.

Use a fresh [Playwright browser context](https://playwright.dev/docs/browser-contexts) per test. Use
the same configured Next.js port for navigation and readiness. Keep the loopback probe separate from
the trusted browser origin. Verify host-only cookies stay isolated between development, browser
tests and [Mailpit](04-configuration.md#local-defaults). Use isolated test environment variables and
the [test database](04-configuration.md#test-database-configuration). Keep development servers
manually managed on their usual ports. Unit and API tests must run without starting application
servers.

### Playwright parallelism

Start with [`workers: 1` and `fullyParallel: false`](https://playwright.dev/docs/test-parallel) in
the root configuration. Run tests sequentially locally and in CI. Leave CI sharding disabled.

### Playwright timeouts and retries

Use these [timeouts](https://playwright.dev/docs/test-timeouts) and
[CI settings](https://playwright.dev/docs/api/class-testconfig) in the root Playwright
configuration. All durations are in milliseconds.

| Setting                 | Value                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `timeout`               | `30_000`                                                                               |
| `expect.timeout`        | `5_000`                                                                                |
| `use.actionTimeout`     | `10_000`                                                                               |
| `use.navigationTimeout` | `15_000`                                                                               |
| `webServer.timeout`     | `120_000`                                                                              |
| `retries`               | `0` locally and for unit and API tests everywhere. Use `1` for browser projects in CI. |
| `forbidOnly`            | `true` in CI                                                                           |
| `failOnFlakyTests`      | `true` in CI                                                                           |

Use the browser retry for diagnostics. A test that passes only on retry still fails CI.

### Playwright diagnostics and reports

For credential-bearing authentication tests only, disable screenshots,
[traces](https://playwright.dev/docs/trace-viewer) and video locally and in CI, including retries.
Prevent sensitive capture by automatic accessibility snapshots and `error-context.md` attachments.
Sanitize assertions, reporter output and logs. Keep reports and any uploaded artifacts free of
credentials. Preserve the defaults below for unaffected suites.

Use [`authTest`](../../apps/web/tests/e2e/auth-test.ts) for these browser tests. Enter secrets with
`fillPrivate` and compare them inside `checkPrivate` using boolean results. Playwright records
ordinary fill and keyboard arguments in HTML step titles. Keep secrets out of locators, assertions,
test names, source excerpts and attachments. Recheck snapshot suppression on Playwright upgrades.

Before accepting this exception, deliberately fail an isolated synthetic test with recognizable
dummy credentials. Verify the intended failure occurred. Inspect console and CI output, reports,
attachments and artifact contents for those values, including on retry. Check that sensitive
snapshots were never captured and that unaffected tests retain normal diagnostics.

| [Diagnostic](https://playwright.dev/docs/test-use-options) | Local               | CI                                   |
| ---------------------------------------------------------- | ------------------- | ------------------------------------ |
| `use.screenshot`                                           | `"only-on-failure"` | `"only-on-failure"`                  |
| `use.trace`                                                | `"off"`             | `"on-first-retry"` for browser tests |
| `use.video`                                                | `"off"`             | `"off"`                              |
| Reporters                                                  | `list`              | `github` and `html`                  |

Playwright
[cleans its output directory](https://playwright.dev/docs/api/class-testconfig#test-config-output-dir)
on each invocation. Keep the browser outputs separate from the unit and API outputs.

| Configuration              | `outputDir`              | CI HTML `outputFolder`        |
| -------------------------- | ------------------------ | ----------------------------- |
| `playwright.config.ts`     | `test-results/unit-api/` | `playwright-report/unit-api/` |
| `playwright.e2e.config.ts` | `test-results/e2e/`      | `playwright-report/e2e/`      |

Set [HTML reporter](https://playwright.dev/docs/test-reporters#html-reporter) `open` to `"never"`.
Follow the [CI upload policy](10-development-workflow.md#ci).

## Development push safeguards

Run `pnpm --filter @taskimum/api check:push` after changes to the push command, Drizzle Kit or
Postgres.js. This separate check requires PostgreSQL 19 binaries. It uses the default Windows
installation or accepts the binary directory as its argument. It starts a disposable cluster under
`apps/api/.tmp-review/`, simulates terminal input and checks the resulting schema and data. It
leaves the Windows service and local databases alone.

Test the [development push rules](04-configuration.md#development-database-push) using isolated
fixtures. Reject wrong environments, hosts, databases, roles, conflicting overrides and `--force`
before connecting. Confirm that development credentials cannot access a simulated production
database.

Verify the preview hides credentials. Test Escape, default cancellation, missing input and explicit
approval for both additive and destructive changes. Only approval may apply changes. Check that a
populated table survives cancellation and that connection and SQL errors return a nonzero exit code.
Verify that a supported dry run leaves the schema unchanged.

## Test database safeguards

Verify that conflicting inherited database credentials stop local tests and migrations before
connecting, without exposing values. See
[environment loading](04-configuration.md#environment-loading).

Use the [isolated test configuration](04-configuration.md#test-database-configuration) locally and a
fresh, disposable PostgreSQL instance in CI. Before destructive operations, verify the connected
database and account against the intended test target. Abort if the identity cannot be confirmed.

Use predictable, isolated fixtures independent of
[development sample data](10-development-workflow.md#development-sample-data). Verify data isolation
before allowing parallel database tests.

## Foundation acceptance checks

- Verify [build identification](03-architecture.md#build-identification) with and without a commit
  SHA. Check startup logs and the two response fields. Before deployment, verify trusted access
  works, public routes and direct public port access cannot retrieve the response, and health checks
  and public headers omit build metadata.

- Before deployment, verify [network isolation](08-security.md#network-isolation) from outside the
  private network. Confirm the application works over HTTPS, direct service ports are unreachable
  and public requests cannot retrieve Fastify responses from `/health/live`, `/health/ready` or
  `/version`. Confirm trusted internal probes still work.
- Test [internal health checks](03-architecture.md#health-and-readiness) with PostgreSQL available
  and during an outage after startup. Expect liveness to stay at 200 and readiness to return 503
  during the outage. Verify recovery, public route isolation, cache controls, safe responses and
  logging.
- In the web unit suite, exercise `checkApiReadiness` with simulated responses for success, HTTP 503
  and recovery. Reject invalid responses without including their contents in errors.

- Test [backend startup and shutdown](03-architecture.md#backend-startup-and-shutdown)
  independently. Confirm invalid configuration and unavailable required dependencies prevent
  listening without exposing secrets. Verify repeated signals trigger one shutdown and in-flight
  requests finish before the pool closes.

- Verify Windows and Linux clean installs, peer checks, dependency audits, build-script restrictions
  and production builds.
- In CI, test the [architecture lint rules](05-coding-conventions.md#architecture-lint-rules) with
  deliberate violations of export visibility, restricted literal imports and computed
  cross-workspace imports. Check each case independently and confirm that permitted literal dynamic
  imports pass. Include an `import(target)` with the other app’s package name assigned to `target`
  and a direct re-export of an `@private` symbol. Report gaps in Biome coverage.
- Render Astryx through Next.js, test native bindings and exercise HTTP requests through the web app
  to Fastify. Include success, invalid request, authorization and safe error cases.
- During development, generate temporary migration files from the current schema for migration
  tests. Apply migrations against disposable PostgreSQL. In CI, roll back and reapply each
  [safely reversible migration](05-coding-conventions.md#database-migrations). Verify that existing
  data survives the round trip. In the [disposable CI setup](../../scripts/ci-database.sh), reverse
  dependencies in order, removing dependent tables before the
  [registration mode type](https://www.postgresql.org/docs/current/sql-droptype.html). Avoid blanket
  `CASCADE`. Compare the ordered migration history with the expected journal entries and SQL hashes
  after application, reversal, reapplication and replay. Never assume a fixed migration count.
- In the Integration job, run
  [migration regression tests](../../apps/api/tests/integration/check-migrations.ts) with the real
  test migration command, temporary fixtures and the existing disposable PostgreSQL instance. Fail
  the second of two pending migrations. Neither schema change nor history entry may persist.
  Preserve existing data and committed history. Correct the batch and use a PostgreSQL lock to pause
  it while a competing command runs. Require prompt rejection of the competitor, successful
  completion of the first command and no changes on replay. Verify that the
  [migration lock](10-development-workflow.md#migration-execution) releases after failure and
  success.
- Check that regenerating migrations from the unchanged Drizzle schema produces no new changes. In
  the API type check, compile valid selections and inserts. Require compile-time rejection of
  invalid enum values, wrong scalar types, missing required fields, writes to generated and
  identity-always columns and invalid query predicates. Verify inferred select and insert types
  against a migrated database, including generated columns. Check driver mappings for UUID, date,
  timestamp, numeric, bigint, JSONB, enums, nullable fields, defaults and identity columns.
- Check for nested `Generated<GeneratedAlways<T>>` and potentially writable nullable computed
  values. Verify scalar and nullability preservation and reject writes at compile time for both
  nullable and required generated columns. Evaluate a narrow final-column correction only after
  reproducing the issue.
- Generate OpenAPI and Hey API output reproducibly and
  [check for drift](10-development-workflow.md#root-script-names). Compile
  `apps/web/tests/fixtures/api-types.ts` with the web app to verify request paths, inputs, responses
  and error codes. Confirm the output contains no SDK or HTTP client runtime. Check the parser
  dependency chain and compatibility with the selected stable compiler.

### Handler timeout check

Run `apps/api/tests/integration/check-handler-timeout.ts` through `pnpm check`. Use a real loopback
HTTP connection because
[Node.js can emit request close after normal body completion](https://nodejs.org/api/http.html#event-close_2).
Verify that reading JSON leaves `request.signal` active, slow requests with and without bodies reach
the deadline and return HTTP 503, and a client disconnect after upload cancels pending work. Use a
short route deadline for the check and verify the configured
[server deadline](04-configuration.md#fastify-timeouts) separately.

### API rate limit tests

Verify the [private API limit](08-security.md#rate-limiting) across matched and unmatched requests,
including malformed URLs and invalid JSON. Test concurrent requests at the threshold, HTTP 429,
`Retry-After`, recovery after the window expires and both health probes during throttling. Check
IPv4 and IPv6 grouping and confirm that untrusted forwarding headers cannot reset the allowance.

### Request logging tests

Capture [Fastify logs](10-development-workflow.md#logging) with logging enabled for these checks.

- Verify serializers and redaction on success and failure. Include fake secrets and sensitive
  content and confirm none appear in logs.
- Match each successful and failed request to its server-generated `requestId`. Check that error
  responses carry the same ID.
- Verify unknown routes log `"unmatched"`.
- Verify matched routes retain their template even when a resource is missing and the response is
  `404`.
- Assert exactly one completion log per request when the configured level permits it.
- Return a late result after a handler timeout. Confirm neither the raw URL nor a fake query token
  appears in the completion log or any follow-up warning.
- Separately verify
  [LOG_LEVEL defaults and overrides](04-configuration.md#api-variables-from-planning), including
  silent tests.

### Database permission tests

Verify the [database roles](04-configuration.md#postgresql-roles) and
[test credentials](04-configuration.md#test-database-configuration) on disposable PostgreSQL
instances only.

- Application roles can read and modify authorized data.
- Application roles cannot create, alter or drop application tables.
- Migration roles can make schema changes.
- No application or migration role has superuser privileges.
- Both test roles are denied access to a separate disposable database representing development.
- Missing or incorrect test credentials stop execution before any data changes.
- Running applications have no access to migration credentials.

Use [explicit permissions](04-configuration.md#postgresql-roles) in CI. Check all nine tables after
initial and repeated setup, including existing objects, defaults, ownership, inherited and public
access. Exercise allowed and denied operations as the actual runtime role. Verify the restricted
settings insert and rejection of explicitly listed protected columns even with `DEFAULT`. Exercise
[provisioning](04-configuration.md#permission-provisioning) on fresh installation, migration,
rollback and isolated restoration. Include excessive global and schema defaults before table
creation, existing grants and denied history access. Force verification failure and check permission
rollback and startup refusal. Verify settings, accounting and recovery row locks. Deny all recovery
updates except `slot`, check the application never updates slots and verify retention deletion
without granting event updates.

Test each schema defect independently. Change the authentication version default and remove
workspace slug uniqueness. Require both permission application and API initialization to fail until
repaired. Also test missing keys, changed foreign key actions, weakened checks, checks awaiting
validation, an index on the wrong column and changed registration modes. Repeat verification with
`IntervalStyle = 'iso_8601'` and with identifier quoting enabled. Confirm the original settings
survive both successful verification and rollback.

For [authentication key state](03-architecture.md#authentication-key-state), confirm runtime reads
succeed and every write and schema change is denied. Verify explicit administrative initialization
before owner setup and database rejection of duplicate rows, invalid IDs and malformed fingerprints.

## Drizzle mutation tests

For both `db` and `tx`, include positive and negative API lint fixtures for
[Drizzle mutations](05-coding-conventions.md#drizzle-mutation-safeguards). Verify that updates and
deletes with explicit filters pass and that omitting `.where()` fails with the corresponding rule.
At the service boundary, test that missing and undefined filters cannot change data. Use the
isolated test database to verify that other users' and workspaces' rows remain unchanged.

## Database cancellation tests

Use [disposable PostgreSQL](#test-database-safeguards) and controlled interruptions to verify
[cancellation](04-configuration.md#database-cancellation). Retain the database fixtures and repeat
the applicable checks with each real workflow as it becomes available.

- Check the
  [timeout settings and units](04-configuration.md#postgresql-query-and-transaction-timeouts) on
  application and integration-test connections. Confirm migrations and maintenance remain outside
  the application query deadline.
- Cancel during connection acquisition, an active query and immediately before transaction
  completion. Check the remaining cumulative handler budget across multiple sequential statements.
  Cancel an active Drizzle statement within the remaining time. Check rollback, absence of later
  work and reuse of the same backend with its original timeout.
- Simulate silence after submission, after a committed write and while awaiting commit confirmation.
  Test confirmed and unanswered cancellation. Verify silent connections release pool capacity,
  unusable connections are replaced and subsequent healthy requests succeed.
- Run concurrent authentication requests with pipelined queries on one connection. Verify the
  initiating timeout and other affected queries, including `CONNECTION_DESTROYED`. Distinguish
  unsent queries, confirmed cancellation and uncertain writes through nested driver errors. Check
  that diagnostics expose no SQL, parameters or sensitive data.
- Interrupt registration during locking and insertion. Confirm failed transactions release row
  locks. Lose the registration commit acknowledgement and check
  [bounded reconciliation](03-architecture.md#interrupted-authentication) against the original user
  and workspace IDs. Verify no automatic replay or session issuance and confirm a fresh sign-in can
  recover access to an already-created account.
- Exercise slow request bodies, sequential queries, handler deadlines and client disconnects. Once
  cancellation is observable, start no further application work. Verify interrupted requests never
  automatically repeat OTP consumption, user creation, session creation or email delivery.
- Exercise [interrupted transactions](03-architecture.md#interrupted-authentication) before
  submission, after SQL success and during commit with both eventual rollback and commit. Force
  `40001` and `40P01`. Verify one authentication attempt and retain eligible non-authentication
  retries.
- Saturate the pool, exhaust the remaining budget and cancel during reconciliation. Verify at most
  one bounded primary read on a different healthy connection. Include acquisition and processing.
  Commit after an unchanged read and simulate a concurrent change with the same version increment.
  Neither observation proves the original result. Never release withheld secrets from a lookup.
- As each flow ships, check browser, CLI, application and driver for independent replay. Preserve
  committed OTP charges after later failures. Distinguish definitely unsent credentials from
  uncertain delivery. Restrict cleanup to the exact committed session within budget. Lose SMTP
  acknowledgements and security events. Check sanitized warnings, unchanged established results, no
  speculative notifications and no invented event outcomes.

## Product coverage

As each product table is implemented, verify that Drizzle infers the exact allowed values of
`project_status`, `task_type`, `task_status`, `task_priority`, `task_activity_event_type`,
`idea_status` and `milestone_status` on reads and inserts. Account for column defaults. Reject
unknown values in type tests and in PostgreSQL. Revisit any enum that widens to `string` or loses a
value.

- Check [navigation defaults](07-ui-ux.md#navigation-and-discovery), project search by key and name,
  grid and list switching, and task view precedence across URLs, users and projects. Verify
  [workspace slugs](03-architecture.md#workspace-slugs) have the exact format, are unique, contain
  no personal data and survive renames. Reject malformed slugs and runtime slug or owner updates.
  Force collisions at registration and initial owner setup. Verify full rollback, sanitized
  warnings, preserved OTP consumption and no automatic replay.
- Cover [shared interface states](07-ui-ux.md#shared-interface-states) and
  [milestone UI checks](12-implementation-plan.md#ui-checks-before-each-milestone), including
  clearing empty searches, archive visibility, focus, reduced motion and System theme overrides.
- Test [notifications and errors](07-ui-ux.md#notifications-and-errors) in both error boundaries.
  Check one main landmark, the heading and description inside the alert, keyboard retry outside it
  and successful recovery. Verify the 404 status and return link without an error announcement.
  Check for duplicate announcements with a screen reader separately from DOM assertions.
- Test [confirmations](07-ui-ux.md#confirmations) by keyboard. Verify initial focus, cancellation,
  captured targets, immediate closure on confirmation, visible focus and pending feedback. Delay
  requests and verify no duplicate submission or automatic replay after an uncertain outcome.
- Verify the [header](07-ui-ux.md#layout-and-typography) has one Taskimum link for both the logo and
  name. Check the tab order and appearance selector name. At narrow widths and with enlarged text,
  check wrapping with and without the appearance save warning. Verify the warning is accessible and
  nothing clips or scrolls horizontally.
- Test the [skip link](07-ui-ux.md#layout-and-typography) on short pages and pages with
  independently scrollable regions at normal and enlarged text sizes in Light, Dark and System.
  Verify visible link focus, activation with Enter, focus in the single main landmark and visible
  focus on the next control reached by Tab. Identify the active scroll region immediately after
  activation, before scrolling or pressing Tab again. Check keyboard scrolling and subsequent
  navigation. Verify focus movement manually with a screen reader separately from automated checks.
- Exercise the [navigation guard](07-ui-ux.md#shared-interface-states) with unsaved workspace,
  profile and onboarding edits and unresolved conflicts. Test both brand targets, keyboard and
  modified clicks, Back, Forward, multi-entry jumps, repeated URLs and unload. Dismissing a warning
  keeps the draft, URL and exact history entry. Accepting it continues navigation. Check for stale
  prompts after save, cancellation, unmount or account switch. Authentication redirects and session
  invalidation must still work.
- Verify
  [production CSS order](https://nextjs.org/docs/app/getting-started/css#ordering-and-merging) and
  [Neutral styles](07-ui-ux.md#styles), including Figtree fonts in both light and dark modes on the
  application and standalone global error screen. Check source and tests for missing stylesheets and
  undefined CSS variables.
- Verify visible keyboard focus on Astryx controls and programmatically focused native elements.
  Check pending forms including the workspace form during a delayed save, and authentication
  recovery controls after private content is hidden.
- Test [appearance preferences](07-ui-ux.md#appearance-preferences) in all four browser projects.
  Check all three modes, operating system changes, first paint and hydration across reloads,
  navigation, new tabs, sign-out, account switches and 404s. Check the standalone error fallback.
  Verify [cookie attributes](04-configuration.md#appearance-cookie), expiry, removal, invalid
  values, rejected origins and unchanged CSP. Simulate a failed save and silent cookie rejection.
  Verify local selection survives both, only the failed action warns and neither triggers a retry or
  a verification request.
- Delay the first save while selecting Light → Dark → System by keyboard and pointer. Verify one
  in-flight save per tab, only the final pending choice is sent and System survives reload. Confirm
  response updates preserve unsaved forms, focus, scroll, navigation, authentication and onboarding
  even when effects run again.

For the personal-workspace MVP, exercise competing edits in two tabs or sessions of the same
account. Use separate accounts for access-denial tests. Keep human and AI attribution, authorization
and revocation tests. Run positive tests involving multiple authorized human collaborators when
shared workspaces are introduced.

- Test [archived project protection](03-architecture.md#project-archive-protection) through the UI,
  direct API requests and applicable MCP tools. Verify viewing and authorized document export still
  work. Reject writes to the project and its contents, including requests from tabs opened before
  archiving. Compare child statuses, archive states and timestamps before archive and after
  restoration. Verify confirmed project deletion still works.
- Exercise [conflict checks](03-architecture.md#concurrent-edits) with same-field and unrelated
  edits. Reject stale conflicting writes without losing independent updates. Recheck permissions,
  version and relevant counts on permanent deletion.

- Test [idea filters](06-product-requirements.md#idea-filters) with active and archived ideas across
  all statuses. Select multiple statuses and verify the results match either status within the
  chosen archive state. Reload the URL and verify the same filters apply. Clear filters and verify
  active ideas of every status return. Preserve a non-default sort throughout.
- Test [idea sorting](06-product-requirements.md#idea-sorting) with different creation and update
  orders. Verify the default excludes archived ideas and orders by `updated_at DESC, id DESC`. Test
  both directions for both timestamps, including ties across page boundaries with no missing or
  repeated ideas in an unchanged list.
- Test [archived ideas](07-ui-ux.md#archived-ideas) through the UI and direct API requests. Allow
  viewing, block edits and manual association changes from either side, and verify restoration
  permits editing again. Permanent task deletion may still remove its association. Verify archive
  age never triggers deletion.
- Test [deletion conflicts](03-architecture.md#individual-idea-deletion) in two sessions. Cover
  restoration, editing followed by rearchiving, removal of a linked task and a change to the
  archived task count alone. Reject a stale version even when counts match and changed counts even
  when the version matches. Neither case may delete the idea. Recheck on every retry. Test
  concurrent deletion and loss of access, including access loss combined with changes. Disclose no
  changes after access loss.
- Test [individual idea deletion](06-product-requirements.md#idea-archive-and-deletion). Reject
  deletion of active ideas and unconfirmed requests. Verify the
  [confirmation dialog](07-ui-ux.md#individual-idea-deletion-confirmation) shows the correct title
  and project, warns that deletion is irreversible and distinguishes deleted links from preserved
  tasks. Check zero counts and a mix of active and archived tasks. Verify initial focus on Cancel
  and no typed confirmation. Cancellation preserves all data. Confirmed deletion removes the
  archived idea, its links and associations while preserving linked tasks. Retain the project
  deletion exception.
- Test [idea status](03-architecture.md#idea-storage) with an omitted value (defaults to `new`),
  null and unknown values (rejected), and every transition. Verify that archive and restore preserve
  status and that changing either an idea or a linked task leaves the other status unchanged.
- Test [idea versions](03-architecture.md#idea-version) starting at zero and reject negative values.
  Check one increment per modifying operation, including multi-field saves and automatic task
  removal. Verify unchanged saves and rollbacks preserve the version. A title edit must not block a
  pending description edit. Saving the changed description increments both counters.
- Check [idea timestamps](03-architecture.md#idea-timestamps) on creation and after each tracked
  change, including link reordering and task association changes. Verify that `created_at` stays
  fixed, archive sets `archived_at` and restore clears it. Views, unchanged saves and edits to
  linked tasks must preserve all idea timestamps.
- Verify that [idea creation](03-architecture.md#idea-storage) records the creating user and rejects
  a missing creator at the database level. Edits must preserve the creator. Verify another account
  cannot access the idea.
- Verify that archiving and restoring either side preserves
  [idea and task associations](03-architecture.md#idea-and-task-associations). Permanently delete
  each side separately and check that only its associations disappear. Task deletion must update
  modification times on linked active and archived ideas, preserve archive state and leave unrelated
  ideas untouched. Force a rollback and verify that the task, associations and timestamps are
  restored.
- Test [milestone storage](03-architecture.md#milestone-storage) with a generated UUIDv7. Reject
  null or missing project references and direct deletion of a project whose only dependency is a
  milestone. Verify project archive and restore preserve milestones. Deleting one milestone must
  detach and preserve its tasks.
- Test [assignment storage](03-architecture.md#milestone-assignment-storage) directly in PostgreSQL.
  Accept unassigned tasks and same-project references. Reject missing and cross-project references
  and direct deletion of an assigned milestone. Through the API, verify deletion clears assignments,
  updates modification times and increments versions once on active and archived tasks. Preserve
  archive state, status, content and unrelated tasks. Force a failure after detachment and verify
  full rollback.
- Run the shared title validation cases for [milestones](06-product-requirements.md#milestones) on
  creation and edit in the frontend and backend. Test 1, 255 and 256 visible characters. Check
  2,047, 2,048 and 2,049 UTF-8 bytes independently for the trimmed title and final comparison value,
  including Unicode expansion. Accept the exact limits and reject overflow without truncation.
  Reject same-project duplicates across all statuses, including case variants and concurrent
  submissions. Allow reuse across projects and exclude the current milestone when checking an edit.
- Test [milestone filters](06-product-requirements.md#milestone-filters) with default and multiple
  statuses, combined restrictions and a URL reload. Switch from Overdue only to
  [Archived](07-ui-ux.md#archived-milestones). Verify both final statuses are selected and Overdue
  only is cleared and disabled. Clear filters and verify default values, restored overdue controls
  and unchanged non-default sorting.
- Test [milestone sorting](06-product-requirements.md#milestone-sorting). Verify overdue milestones
  appear first by default and archived milestones are excluded. In a mixed-status list, include a
  Completed milestone with an earlier target date than an overdue Active milestone. Check both
  directions for all three sorts, undated milestones last for either target date direction and
  stable ID ordering across page boundaries for ties.
- Test [milestone target dates](06-product-requirements.md#milestone-target-dates) with omitted,
  cleared, past, current and future values. Round-trip `YYYY-MM-DD` across time zones. Reject
  invalid dates and timestamps. Check the overdue boundary at workspace midnight, including daylight
  saving transitions and a change of workspace time zone. Exclude Completed, Canceled and undated
  milestones.
- Verify the [scheduling warning](07-ui-ux.md#milestone-scheduling-warning) on assignment and
  changes to either date. Allow saving and preserve the chosen dates. Expect no warning when either
  date is missing or the task is due on or before the target date.
- Verify [milestone timestamps](03-architecture.md#milestone-timestamps) default to the creation
  time and `created_at` never changes. Check `updated_at` after each tracked field edit, assignment
  and removal. Moving a task must update both milestones and leave unrelated ones unchanged. Views,
  unchanged saves and completing or editing an assigned task without moving it must preserve both
  timestamps.
- Test [milestone progress](06-product-requirements.md#milestone-progress) with a parent and subtask
  assigned separately, together and to different milestones. Verify five Done and three unfinished
  tasks plus one Canceled and one archived task yield 5 of 8 (62.5%) and a warning on completion.
  Recalculate after reassignment, status changes, archive and restore. Verify 100% when all eligible
  tasks are Done. Hide the percentage for empty and fully excluded sets. Neither case with zero
  unfinished tasks should trigger a warning.
- Test the [milestone deletion dialog](07-ui-ux.md#individual-milestone-deletion-confirmation) with
  zero and mixed active and archived task counts. Verify project, title, consequences, initial
  Cancel focus and no typing requirement. Cancel without changes. Reject unconfirmed deletion, lost
  access and restored milestones. Restore and rearchive a milestone while its dialog is open. Verify
  that the version advances twice and the original confirmation cannot delete it even with unchanged
  counts and modification time. Require fresh confirmation for stale versions or changed counts,
  including an archived count change with the same total and version. Verify detachment activity for
  every surviving task.
- Check the [milestone version](03-architecture.md#milestone-deletion-checks) starts at zero,
  rejects negative values, increments once per modifying operation and survives unchanged saves and
  rollbacks. Verify description edits advance both counters and unrelated edits preserve the
  description version.
- Test [milestone archiving](06-product-requirements.md#milestone-archive-and-deletion) for
  Completed and Canceled milestones. Reject archiving an Active milestone. Check that each archive
  and restore changes only `archived_at` and increments `version` by one. Preserve `updated_at`,
  `description_version`, status, status timestamps and assignments. Verify
  [list and selector exclusions](07-ui-ux.md#archived-milestones) without hiding existing
  assignments. Block milestone field edits and reopening until restoration. Reject individual
  permanent deletion before archiving. Verify there is no automatic archiving or deletion.
- Test [milestone assignment rules](06-product-requirements.md#milestone-assignments) through the
  [selector](07-ui-ux.md#milestone-selector) and API. Accept only Active, unarchived destinations in
  the same project. Reject a new assignment if the destination closed after selection. Preserve
  existing assignments through completion, cancellation and unrelated task edits. Allow removal and
  reassignment from every milestone state. Block manual changes on archived tasks. Verify the
  surviving task version increments once per assignment change. Permanently delete an assigned task
  and verify automatic removal. Check [timestamps](03-architecture.md#milestone-timestamps) and
  recalculated progress on all affected milestones while preserving status and archive state.
- Test [milestone status transitions](06-product-requirements.md#milestone-status-transitions) in
  the UI and API. Verify the Active default, reject null and unknown statuses, and require reopening
  between final statuses. Verify completing the last task leaves the milestone Active. Test
  proceeding and canceling at the unfinished-task warning. Check
  [status timestamps](03-architecture.md#milestone-status-timestamps) on creation and reopening
  (both null), completion and cancellation (only the matching time set), and unrelated edits
  (unchanged). Repeat each final status after reopening in a later transaction and verify a new
  time. Neither completion nor cancellation changes task statuses.
- Verify [milestone creation](03-architecture.md#milestone-storage) records the original user and
  rejects a missing creator at the database level. Edits, status changes, archive and restore must
  preserve the creator. Verify another account cannot access the milestone.
- Test [document saving](07-ui-ux.md#document-saving) with the button and both keyboard shortcuts,
  unsaved navigation and warnings just below and at 80% of each limit.
- Check [document list](03-architecture.md#document-list) ordering, title search and archive
  exclusion. Test [lifecycle](03-architecture.md#document-lifecycle) counters and timestamps,
  read-only archives, title reservation, restoration, cancellation, stale deletion and the project
  deletion exception.
- Test [Markdown transfer](06-product-requirements.md#markdown-transfer) with both extensions,
  invalid UTF-8, unsupported types, multiple files and 524,287, 524,288 and 524,289 source bytes.
  Reject oversized converted content independently. Verify supported formatting round-trips, raw
  HTML never executes, filenames are safe and loss warnings precede conversion without changing the
  original.
- Test [Markdown import titles](07-ui-ux.md#markdown-import-titles). Suggest `Release 1.2` for
  `Release 1.2.md`. Allow edits before import. For invalid titles, existing duplicates and a
  concurrent save that claims the title, preserve the selection and allow retry after manual
  correction. Verify that competing imports create only one document under the contested title and
  leave its content intact.
- Apply the shared title validation cases to [documents](06-product-requirements.md#documents) on
  creation, rename and Markdown import. Check 1, 255 and 256 visible characters and 2,047, 2,048 and
  2,049 UTF-8 bytes independently for the title and comparison value. Reject duplicate titles within
  a project, including case and NFC variants and concurrent submissions. Allow unchanged titles on
  edit and reuse across projects.
- Test [document limits](03-architecture.md#document-size-limits) independently in the editor and
  API at 99,999, 100,000 and 100,001 visible characters and 786,431, 786,432 and 786,433 serialized
  UTF-8 bytes. Include formatting-heavy documents and converted Markdown. Accept exact limits. Check
  [warnings](07-ui-ux.md#document-size-warnings) for both limits. Verify oversized content and
  oversized request bodies leave saved content and local drafts intact without truncation.
- Test [concurrent renames](03-architecture.md#document-renames) from two tabs, including a
  capitalization-only change. Verify the stale write returns HTTP 409 without overwriting the saved
  title. Check [review and retry](07-ui-ux.md#document-rename-conflicts), including another rename
  during review. Verify a content edit does not block renaming and a rename preserves content and
  its version. Distinguish duplicate titles on other documents from stale edits.
- Test [document content versioning](03-architecture.md#document-content-version) from zero and
  reject negative versions. A rename in one tab must survive a content save in another. Verify one
  increment for changed content and none for renames or unchanged saves. Simulate competing web
  edits. Verify HTTP 409 for a stale conflicting REST save and no overwrite. Test denial of MCP
  document access. Exercise [draft recovery](07-ui-ux.md#document-edit-conflicts), including a
  second conflict during a manual merge.
- Create a document with only a title, reopen it, add text, clear it and reopen it again. Verify
  both blank states contain an editable empty paragraph. Check that an insert omitting `content` or
  passing SQL `NULL` fails. Test [server validation](08-security.md#document-content-validation)
  with JSON `null`, malformed and root-only states. Preserve existing content on rejection. Verify
  Markdown import and export leave no second stored copy.
- Test [document attribution](03-architecture.md#document-storage) on creation and Markdown import.
  Verify both IDs start with the acting user. With shared workspaces, verify a different authorized
  editor changes only the last editor attribution on rename or content change. Unchanged and
  rejected saves preserve both IDs. Neither role bypasses current project permissions.
- Test [document storage](03-architecture.md#document-storage) with generated UUIDv7 IDs. Reject
  null and nonexistent project references and direct deletion of a project whose only dependency is
  a document. Verify project archive and restore preserve document IDs and content.
- Test [document scope](06-product-requirements.md#documents) through the UI and API. Require
  exactly one project. Check project permissions on list, read, create, edit, delete, import and
  export. Verify that a copied URL or a document ID from another project grants no access. Recheck
  after project access is revoked. Verify the flat list exposes no nesting, private access controls
  or public sharing links.
- Test [milestone scope](06-product-requirements.md#milestones) with multiple milestones in one
  project and zero, one and multiple assigned tasks. Require exactly one project per milestone.
  Enforce current project permissions and reject cross-project assignments even when the user has
  access to both projects.
- Test [idea scope](06-product-requirements.md#ideas) with zero, one and multiple
  [associations](03-architecture.md#idea-and-task-associations) in both directions. Concurrent
  requests for the same pair must leave one row. Test direct inserts into `idea_tasks` independently
  of API validation. Accept a valid pair and reject a duplicate, null IDs and a cross-project pair
  using either project ID. Unlinking a pair must preserve both records and all other associations.
  Recreate the pair in a later transaction and verify that `created_at` reflects the new transaction
  start time. Require one project per idea and enforce current project permissions. Reject
  cross-project links even when the user can access both projects.
- Compare every Fastify method and path across the specification, OpenAPI and generated TypeScript
  contracts. Keep Next.js handlers and the owner CLI outside that inventory. Type-check the web
  application against the generated contracts and test its production build with the isolated API.
- For [sign-in mutations](03-architecture.md#sign-in-contracts), accept `application/json` and
  `application/json; charset=utf-8`. Reject missing content types with bodies, plain text, forms,
  malformed or oversized bodies, query parameters, extra properties and client-controlled identity,
  purpose, profile or registration eligibility. Check normalization, byte limits, leading zeros,
  no-store headers, exact 202 payloads, typed generic failures and absence of private verification
  results in responses, logs and storage.
- Test missing registration settings, an isolated failed lookup inside an active transaction, failed
  recovery and connection loss. Verify existing accounts can continue only with reliable identity
  and accounting. Suppress a registration resend, reopen registration and reject the old code.
  Preserve the previous code on rejected or rolled-back resends. Fail authentication immediately
  after successful consumption and verify the code stays spent.
- Verify browser detection and backend validation of registration time zones, fallback to UTC for
  missing or unsupported values, unchanged existing workspace settings and translated errors.
- Test the [sign-in contracts](03-architecture.md#sign-in-contracts) through production Next.js
  Server Actions, Proxy and direct Fastify requests. Reject missing or unknown intents. Test both
  verification kind mismatches, generic rejection, consumed versus incorrect code accounting and no
  user, workspace or session creation on rejection.
- Switch intents in both directions, including a live reauthentication code. Check local form
  clearing, shared histories and cooldown, rotation, suppressed cleanup and preservation after
  rejection or rollback. Verify static registration versus shared sign-in email wording.
- Test the availability boolean allowlist, general limits and no-store responses. Distinguish
  disabled, malformed and failed checks, including loss of availability after opening registration.
  Keep existing-account sign-in usable when independently healthy.
- Verify [entry and onboarding](07-ui-ux.md#authentication-entry), default sign-in, explicit
  registration, keyboard submission, whole-code paste, autofill, translated messages and countdown
  announcements. Check safe redirects, history restoration, sign-out before switching, delayed tab
  responses and a valid session appearing between issuance and submission. Preserve it, reject stale
  actions before consumption when possible and reconcile even without tab notifications.
- Check every [OTP form](07-ui-ux.md#otp-resend), including fresh authentication. Verify native
  required and six-character constraints, leading zeros, cursor position, selection replacement,
  clipboard paste, device autofill and explicit submission. Empty and malformed codes must show
  translated field errors. Check focus, error association and clearing on edits, accepted resends
  and step changes. Keep general notices separate and recovery failures generic. Verify the full
  application and check for duplicate announcements manually with a screen reader.
- Test each [OTP rate limit](08-security.md#otp-rate-limits) at and beyond its threshold, including
  direct requests, concurrent resends, normalized address variants, shared IPs and attempts across
  replacement codes. Verify the countdown, HTTP 429 with `Retry-After`, no email on blocked sends
  and restored access after limits expire.
- Test [verification fields](03-architecture.md#verifications) with missing, empty and
  whitespace-only data, invalid expiration times and supported stored formats. Verify immutable
  creation times, update timestamps, request size limits and rejection of unauthorized reads and
  writes. Test concurrent use of one code and check logs for identifiers, values and codes.
- Verify unique [verification identifiers](03-architecture.md#verifications), the expiration index
  and the attempt constraint. Reject duplicate identifiers and out-of-range attempts.
- Verify generated migrations, the 14 columns and exactly three indexes on disposable PostgreSQL.
  Exercise all six kinds and every prohibited nullable-field combination in the database and
  service, including SQL checks that could pass on null. Reject unknown kinds, negative or
  overflowing versions, invalid digest lengths, malformed identifiers, infinite timestamps, updates
  before creation and invalid OTP or authorization deadline relationships.
- Test both canonical identifier formats, address order, mixed identity snapshots and exact HMAC
  bytes across restarts, application and database time zones. Preserve microseconds through both
  Drizzle and Postgres.js. Inspect diagnostics, security metadata and browser responses for
  identifiers and digests.
- Race cleanup with resend and consumption. Retain expired identity OTP rows only for authorized
  resends until the sequence deadline. Reject consumption after OTP expiry. Verify fresh
  verification UUIDs, unchanged authorization deadlines and rejection after elapsed authorization.
  Replace the session between steps, regenerate recovery codes before resend and remove or recreate
  referenced records. Reject missing or stale live references at each step and under final locks.
- Verify [identifier hashing](08-security.md#verification-identifiers) across enabled verification
  flows. Check that stored identifiers omit the original email or token, different purposes for one
  address remain distinct, and lookup, resend, consumption and cleanup work. Check application and
  database logs for exposed identifiers, including on failed lookups. Repeat when adding providers.
- Test [OTP generation and storage](08-security.md#email-verification-codes) on disposable
  PostgreSQL with controlled clocks and synthetic codes. Check secure generation, leading zeros and
  rejection of non-string input, whitespace, signs, non-ASCII digits and incorrect lengths. Verify
  binary round trips, no plaintext storage, no sensitive diagnostics and safe rejection of malformed
  digests. Confirm no email is sent before commit or on uncertain issuance.
- Keep [RFC 4231 vectors](https://www.rfc-editor.org/rfc/rfc4231) alongside application fixtures for
  [canonical OTP input](08-security.md#otp-verification-input). Compare exact bytes and digests
  across processes and restarts. Include null fields, zero and versions beyond JavaScript's safe
  integer range. Reject changes to the format, UUID, purpose, destination, registration context,
  user ID, version or code. Verify shared sign-in and reauthentication compatibility.
- Force consecutive numeric collisions during resend. Verify regeneration using the previous
  context, rollback preserving the previous valid verification and no extra digest history.
- Exercise [planned and emergency rotation](04-configuration.md#otp-secret-rotation) for each key
  and both together. Verify exact fingerprint bytes and ordering. Reject missing, malformed, equal
  or stale keys and missing singleton state without automatic repair. Test API and CLI startup
  during maintenance, including before isolation. Reject concurrent rotations.
- Interrupt maintenance before and after isolation. Confirm the initial timestamp cannot start the
  wait. Test the reset, uncertain isolation, unexpected restarts, partial deployment and exact 300-
  and 900-second boundaries. Combined rotation waits only 900 seconds. Verify immediate emergency
  retirement and no early reopening with a changed accounting key.
- Exercise all accounting scopes, active signup identifiers, in-flight delivery and recovery
  authorizations. Verify no early counter reset, invalidation of outstanding proofs, fresh issuance
  and routine preservation of sessions and saved codes. Lose acknowledgement of the atomic
  fingerprint update and maintenance release. Reconcile on the primary. Restore an old fingerprint
  and verify access stays closed pending reconciliation. Check diagnostics for leaks.
- Race issuance and resends across API processes, including ordinary sign-in against
  reauthentication. Accept at most one issuance per cooldown. Rejected resends preserve the code and
  expiration. Accepted resends invalidate the old code without resetting address-level failures.
  Deliver emails out of order and test lost issuance acknowledgements without automatic replay. Keep
  sign-in, email change and recovery purposes separate as enabled.
- Race correct submissions with one another and with the third incorrect attempt. Race failed
  attempts with resends. Allow one consumption at most. Verify committed wrong attempts update both
  counters together. Test success after two errors and rejection after three even with the correct
  code. Test immediately before, at and after expiry, including expiry between a valid comparison
  and deletion. Change the user authentication version during issuance and verification. Never
  replace the captured version.
- Test [OTP coordination](03-architecture.md#otp-coordination) across restarts and separate API
  processes. Verify the runtime role has the required insert, select, update and returning-column
  privileges. Race first requests creating the same accounting row. Test the last shared IP slot
  across addresses and independent progress for unrelated clients. Race cleanup with requests and
  preserve active accounting. Verify all seven columns, exactly two indexes, deterministic lock
  order across scopes, canonical IP equivalence, stable protected identifiers and scope separation.
  Remove inactive empty rows only after registration context expires or is invalidated.
- Reject unknown scopes, malformed digests, null histories, null or infinite elements, nonstandard
  lower bounds, multidimensional arrays before one-dimensional operations, excess entries and
  prohibited failure histories. Exercise shuffled and repeated timestamps without losing charges.
  Test exact rolling boundaries at microsecond precision, simultaneous limits with different
  deadlines and rounding the longest wait up. Reach ten failures across replacement codes. Check
  charges for missing, expired and exhausted codes and no OTP charge for malformed or blocked
  requests. Compare known and unknown accounts including suppressed sends and throttling. Rotate the
  rate-limit key with active counters across instances and verify no early reset.
- Terminate processes before and after commit, lose acknowledgements, time out locks and fail
  counter updates. Check atomic rollback, durable committed charges, no automatic replay and no
  authentication without confirmed consumption. Distinguish database failures from wrong codes.
  Verify SMTP holds no connection or transaction and failed delivery preserves the charge and
  replacement.
- Verify [Nodemailer's](02-technology-stack.md#authentication-dependencies) bundled declarations
  with strict TypeScript and test real SMTP delivery and per-message cancellation. Reject malformed
  input, repeated recipients even when identical, caller-controlled headers and attachments. Test
  the transport limit independently with two distinct recipients. Verify the actual envelope and
  header target exactly the intended mailbox. Interrupt delivery and check uncertain acceptance
  never causes a resend.
- Exercise [delivery admission](03-architecture.md#authentication-email-delivery) with eligible,
  suppressed and mixed bursts and sustained traffic. Compare public responses, timing distributions
  and subsequent availability. Exhaust all five slots and verify uniform 503 responses without
  issuance or OTP charges. Distinguish 429. Test every release path, including uncertain commits,
  late settlement, delayed timers and disconnects before and after response completion. Verify
  exactly one release per slot, no negative counts, no overbooking and no retained private data.
- Measure capacity 503 counts, peak reservations and active sends separately, occupancy after
  failure, shutdown time with inactive holds, legitimate availability during SMTP degradation and
  recovery after repeated saturation. Aggregate without identifiers. Verify unavailable notification
  capacity preserves committed changes and produces sanitized warnings without replay.
- Exercise each [SMTP timeout](04-configuration.md#email-configuration), the remaining HTTP budget,
  CLI deadline and OTP expiry before sending. Cancel during DNS, TLS, authentication and
  transmission. Keep sends active after successful HTTP completion and accept a later SMTP
  acknowledgement. Cover explicit rejection, confirmed failure, lost final acknowledgement and
  skipped sends. Check all outcomes without replay.
- Test process loss, graceful shutdown and emergency maintenance. Check for unhandled rejections,
  retained requests and lingering resources. Verify missing STARTTLS and invalid certificates
  prevent production delivery. Test automatic certificate hostnames, IP connections with implicit
  TLS and STARTTLS, missing and invalid `SMTP_TLS_SERVERNAME` values and unencrypted local Mailpit.
  Test two separate notifications, isolated Mailpit instances and synthetic recipients. Verify
  diagnostics and artifacts contain no sensitive data.
- In controlled tests, report request-to-issuance, SMTP acceptance and observed Mailpit arrival
  separately. For each measure, give the sample count and report the median, 90th and 95th
  percentiles where the sample size supports them. Identify insufficient samples. Aggregate
  rejection, timeout, uncertain acceptance, concurrent send and resend counts without identifiers.
- Run API clocks ahead of and behind PostgreSQL. Verify the persisted issuance deadline, unchanged
  deadline after incorrect attempts and rejection on expiry during a lock wait. Verify cleanup and
  API clock differences cannot cause early rejection or late acceptance.

- Review every field against its
  [validation rules](03-architecture.md#validation-and-error-handling). Cover valid and invalid
  values, boundaries, omitted, null and empty input where applicable, and attempts to set
  server-controlled fields. Include direct API requests and database constraint checks.

- Test [regular user recovery](08-security.md#regular-user-recovery). Verify one-time display of 10
  codes, copying, downloading, hash-only storage and no administrator retrieval. Reject codes from a
  replaced set, reuse (including concurrent attempts) and unverified replacement addresses. Check
  isolation from owner recovery.
- Verify [recovery code storage](03-architecture.md#recovery-codes) with deterministic digest
  fixtures and binary round trips. Check independent 128-bit generation, purpose and user binding,
  both accepted input formats, leading zeros, case and strict rejection before decoding. Verify all
  ten slots, digest length, uniqueness, fresh UUIDs on replacement and deletion with the user.
- Test all four [recovery code contracts](03-architecture.md#recovery-code-contracts) directly and
  through the production Next.js build, including Server Actions. Verify status never exposes codes
  or digests. Check role exclusion, generic failures and timing for unknown accounts, owners and
  invalid codes. Require freshness immediately before issuance and regeneration. Test just before
  and exactly at 900 seconds and revoke or replace the session during lock waits.
- Reject initial issuance with a missing or stale `expectedSessionId`. Change the session while
  waiting for locks and verify no codes are issued. Require a fresh action after reauthentication.
- Race initial requests and repeat onboarding without overwriting a set. Race regenerations from the
  same version and race regeneration against recovery. Regenerate between display and saved-code
  confirmation and during another tab's reauthentication. Require explicit reconfirmation with the
  original version. Verify stale requests return `409 RECOVERY_CODES_CHANGED` without completing
  onboarding or replacing codes. Switch accounts during issuance, regeneration and confirmation.
  Reject cross-account effects and discard late responses.
- Test zero rows before and after onboarding, each partial count from 1 through 9 and malformed
  sets. Check sanitized warnings, no implicit repair, complete rollback on partial insertion or
  failed validation and only one complete set after success. Verify manual regeneration preserves
  all sessions and `auth_version` even if notification fails.
- Test [repair](08-security.md#recovery-code-repair) only on confirmed inconsistent sets. Reject
  zero records during incomplete onboarding, complete sets, failed reads, timeouts and unavailable
  databases. Reject recovery even with a matching surviving code. Exclude unverified accounts, the
  owner and missing or inconsistent ownership information. Keep owner recovery CLI-only and require
  independent operator authorization.
- Require explicit repair confirmation and a matching session. Switch accounts, revoke or replace
  the session between confirmation and submission and cross 900 seconds while waiting for locks.
  Verify a fresh session still permits repair after loss of email access.
- Race two repairs, repair with manual regeneration and repair with ordinary email replacement.
  Force both lock orders. Capture the complete set version, then remove a slot other than 1.
  Regeneration must reject the incomplete set before repair and the old version after repair. Verify
  the repaired set survives. If email replacement commits first, reject repair under the old
  session. If repair commits first, a valid email replacement must invalidate its codes.
- Permit at most one repair. Check the competing HTTP response for `409 RECOVERY_CODES_CHANGED`.
  Check rollback, uncertain commits, status checks without replay and one-time display. Require new
  confirmation after reauthentication. For repair and regeneration independently, confirm preserved
  sessions and `auth_version`, one notification attempt to the current address and one successful
  `recovery_codes_regenerate` event with SQL `NULL` metadata. Rejected writes must produce neither a
  notification nor a success event.
- Lose the acknowledgement of initial issuance and simulate uncertain commits for both writes.
  Verify translated warnings distinguish confirmed generation with interrupted display from
  uncertain issuance and regeneration. Withhold unconfirmed codes, success events and mail.
  Interrupt display and recover by deliberate regeneration without replay or redisplay.
- Test [recovery limits](08-security.md#otp-rate-limits) across processes and CLI invocations.
  Charge initial and final submissions independently. Check each threshold, database constraints,
  isolation from sign-in, destination limits, no fabricated CLI IP and safe rate-limit key rotation.
  Verify the sequence deadline survives OTP replacement and consumption. Exercise final lock waits,
  equality, CLI confirmation, earlier session freshness expiry and failed revival by resend.
- Check [recovery code setup](07-ui-ux.md#recovery-code-setup) at narrow widths with enlarged text.
  Distinguish individual wrapped codes and read all button labels. Verify **Replace codes** opens
  the warning and only **Generate new codes** confirms replacement. Check keyboard selection and
  exactly one code per line in copied and downloaded text.
- Test both [copy button variants](07-ui-ux.md#copy-buttons) with keyboard activation, stable focus
  and names, exact clipboard contents, pending writes, success expiry and retry. Check missing
  clipboard support, generic failures and a `NotAllowedError` DOM exception. Verify no legacy copy
  attempt, duplicate announcement or disclosure of the copied value in feedback.
- Verify explicit copy, manual selection after clipboard denial, plain-text filename and contents,
  no browser persistence or redisplay via reload or history restoration and no disclosure on
  interrupted responses. Verify plaintext never enters production Next.js caches, screenshots,
  traces or other diagnostic artifacts. Verify the owner CLI never issues regular codes.
- Verify setup issues codes without automatic expiration. Test failed-attempt limits and confirm
  security logs contain events without codes. Manual regeneration requires recent authentication and
  notifies the current address. Successful recovery revokes all sessions and notifies both
  addresses. Both flows must invalidate every old code and issue 10 new ones.
- Verify the [setup warning](07-ui-ux.md#recovery-code-setup). Without email access or codes,
  regular users cannot recover through an administrator or the owner CLI. Check that new accounts
  follow registration rules and cannot access the original account's data.
- Test [recovery completion](07-ui-ux.md#recovery-completion) without automatic sign-in. Verify
  notifications contain no codes, confirmation precedes the redirect and reloading cannot reveal the
  codes again. Close the page before confirmation and verify sign-in with the new address and manual
  regeneration still work.
- Test [identity changes](08-security.md#identity-changes) with altered destinations, substituted
  users, purposes, sessions, versions and saved code records. Reject skipped steps, missing proof,
  changed confirmation data and expired overall authorization despite repeated resends. Interrupt
  the handoff between OTP steps. Revoke or replace the session or expire freshness just before the
  final update. Verify the initiating session is locked and checked.
- Check three separate OTPs when ordinary email change requires reauthentication. Verify each OTP
  expires at the earlier of five minutes and the original deadline. Test session freshness and both
  expiration limits, lock waits, resends and interrupted handoffs at the boundary. Require
  saved-code re-entry by typing or pasting, clear initial form state and check no code persists
  between steps. Verify eligibility alone never consumes a saved code.
- Race recovery with ordinary changes, another recovery using the same code and manual regeneration.
  Race recovery with ordinary sign-in and reject sessions based on the previous version. Race two
  accounts claiming one address, opposing changes and registration on each address. Confirm one
  valid outcome, preserved rate histories and correct invalidation of both registration fields.
- Fail the [account update](03-architecture.md#account-email-update) after version increment and
  session deletion. Verify rollback preserves old recovery codes and sessions while consumed OTPs
  stay spent. Lose commit acknowledgements and verify no replay or code release. Confirm success
  invalidates stale attempts and every session, preserving identity, ownership and data.
- Verify the pre-confirmation warning and rejection of all previous codes after regular email
  changes. Check sign-out everywhere and ordinary reauthentication preserve the set. Exclude the
  owner from regular recovery and code issuance even after an email change. Interrupt completion
  before display. Verify allowlisted, non-cacheable responses, no redisplay and recovery through
  fresh sign-in and regeneration. Fail notifications and check committed results, security events
  and sanitized diagnostics for leaks. Exclude codes from URLs, logs and notifications.
- With public registration enabled, simulate uncertain recovery and email changes with missing or
  failed notifications. Verify no mail is sent on an unknown commit, delivery failure after a
  confirmed commit cannot undo it and missing mail never implies rollback. Check the translated
  warning and ensure recovery guidance cannot accidentally register a second account. Exercise both
  addresses, including the newly unoccupied original address after committed recovery. Verify
  sign-in never creates an account or workspace or proves the recovery outcome.
- Check [email normalization](08-security.md#email-normalization) across all account flows. Confirm
  case and surrounding whitespace variants identify one account, dots and plus tags remain distinct,
  and PostgreSQL rejects uppercase or duplicate inserts. Compare application and database
  lowercasing for accepted addresses under the deployment locale. Test otherwise valid addresses at
  254 and 255 bytes and local parts at 64 and 65 bytes after normalization. Verify frontend and
  backend agree and PostgreSQL rejects direct inserts over 254 bytes.
- Test [display name onboarding](07-ui-ux.md#display-name) for regular users and the owner. Check
  the temporary name, profile edits, Hebrew, duplicates and lengths 0, 1, 100 and 101 after
  trimming. Accept `User` without treating the name as completion. Require the current
  `expectedSetVersion` for regular completion and skip recovery setup for the owner. Switch accounts
  before display-name save and completion, including while awaiting locks. Verify neither stale form
  changes the new account. Verify [the completion timestamp](03-architecture.md#users) starts null,
  rejects client writes and is set by PostgreSQL only once, even with concurrent submissions.
  Profile edits must preserve it.
- Test [avatars](07-ui-ux.md#avatars) in Light and Dark on onboarding and profile settings. Check
  Hebrew, combining marks, joined emoji, leading punctuation, uppercase expansion and the fallback
  icon. Verify that renaming updates initials, all users share the Neutral background in each mode
  and the preview neither overflows nor adds a tab stop or duplicate accessible name. Verify no
  external avatar requests occur and direct attempts to set an avatar URL fail and leave it null.
- Check [user timestamps](03-architecture.md#users) before and after successful and failed sign-ins,
  profile edits, email changes, ordinary requests and session refreshes. Verify `last_login_at`
  starts null and clients cannot set it. Reauthentication and renewal must preserve both
  `last_login_at` and `users.updated_at`. Fail session insertion and timestamp updates independently
  and verify both roll back while consumption stays committed.
- Race submissions of the same OTP across API processes and verify at most one session commits. With
  independently consumed codes for one account, verify both sessions can commit and remain usable
  alongside existing sessions.
- Test [authentication versions](03-architecture.md#session-creation-and-account-wide-revocation)
  with independently controlled PostgreSQL connections. Complete recovery between issuance and
  consumption. Change the version between consumption and insertion or replacement. Reject stale
  attempts even when the email still matches. Delete and recreate the account with the same email
  and initial version. Never transfer an old attempt to the new account or registration.
- Race session creation and replacement against sign-out everywhere, account recovery and verified
  email changes in both commit orders. Revocation must delete any session committed first. If
  revocation commits first, the locked version check must reject the stale attempt. Fail revocation
  and verify session deletion, version increment and account changes roll back together. Test exact
  values beyond JavaScript's safe integer range, rejection of negative values and client writes, and
  no reset, decrement or increment during unrelated operations.
- Measure indexed session lookup time and database load across authenticated Fastify requests.
  Verify each request checks the primary, including immediately after revocation. Check that
  [React memoization](04-configuration.md#caching) deduplicates identical reads only within one
  server render request.
- Test [session lifetime](08-security.md#session-lifetime-and-renewal) with controlled clocks and
  synthetic timestamps. Check immediately before and exactly at 24 hours, seven days without renewal
  and 30 days from creation. Include activity just before renewal becomes due followed by
  inactivity. At exactly the renewal threshold, allow extension only if it advances the effective
  deadline. At exactly either expiration deadline, reject the session across all API processes
  before cleanup, including during cookie-only recovery. Verify cleanup removes sessions even when
  `expires_at` exceeds the absolute limit.
- Exercise renewal through the filtered browser API. GET requests and Server Component rendering
  must never renew sessions. Check no background timer renewal, authenticated POST revalidation,
  origin and CSRF rejection, non-cacheable responses and cookie forwarding through Next.js. Verify
  no automatic replay after failed or interrupted renewal.
- Test [browser renewal](03-architecture.md#browser-session-renewal) with controlled clocks and
  synthetic sessions. Cover keyboard-only, touch, navigation, form and task interactions. Cross the
  threshold in a long-lived tab without a timer. Check substantial clock skew in both directions and
  clock changes while open. Verify `renewAfter` before eligibility, when due and once capped.
  Mounting, focus, visibility changes, hover, mouse movement, prefetching, background fetches and
  automatic revalidation must never trigger renewal.
- Verify one outstanding request per tab across renewal, reconciliation and cookie-only recovery.
  During rapid input, test just before and exactly at the 30-second cooldown and any longer
  `Retry-After` delay. Change the system clock during the wait. Verify no automatic retry, polling
  or delay to unrelated authenticated operations. Check that identity changes reset the schedule.
- Simulate [session lookup failures](08-security.md#session-lookup-failures) during initial load and
  active editing. Cover database outages, network timeouts, unexpected server errors and gateway
  failures. Verify no new protected access, unintended sign-out, cookie removal or mutation replay.
  Preserve in-memory edits where possible. Distinguish confirmed invalid authentication from
  permission denial and throttling.
- Verify initial Server Component reads go directly to Fastify. Check that interactive same-origin
  GET reconciliation returns only allowlisted metadata with `Cache-Control: no-store`, shares the
  per-tab limit and cooldown and never renews, issues cookies or replays a mutation.
- Lose the cookie response after a committed renewal. Check read-only reconciliation before another
  attempt and recovery without a duplicate extension. Exercise a stale tab after another tab renews.
  Start sign-out during renewal and deliver the response late. Check scheduling state stays cleared
  across tabs and no revoked session regains access.
- Race [renewals](03-architecture.md#sessions) across tabs and API processes. Verify PostgreSQL time
  is read after locking, including expiration during the wait. Check no duplicate extension,
  shortening or change to token, creation time or freshness. Change unrelated metadata and confirm
  eligibility is unaffected. Only actual renewal updates `updated_at`. Lose commit acknowledgement
  and verify no assumed cookie or write replay.
- Renew with fewer than seven days remaining. Once capped, verify no further extension requests or
  writes. Repeat [cookie-only recovery](08-security.md#session-cookie-recovery) before and after
  capping. Assert no exclusive session lock, zero session writes, unchanged deadlines and rejection
  without the original credential or after expiry or revocation. Test both modes for strict inputs,
  origin, CSRF, rate limits, ownership and absence of credentials from JSON, logs and diagnostics.
- Check serialized `Expires` against the confirmed effective deadline rounded down to seconds,
  absence of `Max-Age` and preservation of cookie attributes. Test browser storage and delayed
  delivery across supported engines with clock skew. Verify independent server enforcement.
- Deliver responses out of order across tabs, after fresh sign-in and after confirmed, failed and
  unconfirmed sign-out. Include in-flight cookie recovery. Check actual browser cookies and server
  authorization as well as application state. Reconcile using the browser's actual credential.
  Verify stale responses cannot authorize cached data and confirmed account changes clear the
  previous account's state.
- Verify renewal preserves the credential, freshness, revocation and security event behavior across
  API processes. Check strict TypeScript compatibility and repeat on relevant dependency upgrades.
  Reopen the design if race handling cannot be demonstrated.
- Test [session navigation and privacy](08-security.md#session-navigation-and-privacy) after expiry
  and sign-out. Accept a valid internal destination. Reject external, scheme-relative and disguised
  external destinations and fall back to All projects. Compare missing and unauthorized private
  resources across accounts. Check [response headers](04-configuration.md#caching) through the
  proxy. On a shared browser, test Back, open tabs and switching accounts for stale private data.
- Test permanent project deletion immediately before and at the freshness deadline, including direct
  API requests with the correct typed project name. Require fresh authentication, authorization and
  confirmation together. Verify individual resource deletion retains its safeguards without a
  project-level OTP.
- Test [recent authentication](08-security.md#recent-authentication) immediately before and exactly
  at 900 seconds, including direct Fastify requests. Cross the boundary while waiting for locks.
  Confirm PostgreSQL reports the request waiting while the session is still fresh. Release the lock
  only after the database deadline. Check registration changes, recovery code issuance, regeneration
  and repair, and email changes. Verify the rejection leaves protected data unchanged and sends no
  success notifications. Distinguish a code already consumed in a separate transaction. Verify one
  post-lock time sample prevents a stale write. Activity, renewal and cookie-only recovery must
  leave freshness unchanged. Check every protected action and preserve separate authorization and
  email verification rules. Confirm ordinary work remains available.
- Exercise both [reauthentication endpoints](03-architecture.md#reauthentication-contracts) through
  Server Actions and Fastify. Verify strict bodies, origin and CSRF checks, response filtering,
  no-store headers and error precedence. A missing, expired or revoked session takes precedence over
  a UUID mismatch. Ordinary denial must preserve resource privacy and never open the prompt or send
  an OTP.
- Verify the current-session response exposes `sessionId` to the authenticated caller. Keep the
  captured UUID fixed while the prompt is open and out of browser storage, logs, URLs and broadcast
  messages. Reject session IDs in renewal requests.
- Replace the session in another tab of the same account. Send a stale `expectedSessionId` on
  issuance, resend and verification with an otherwise valid code. Expect `409 SESSION_CHANGED`,
  unchanged accounting and an unspent code. Change the session after consumption and verify
  replacement fails, the code stays spent and the new session is never adopted.
- Test [OTP reauthentication](08-security.md#otp-reauthentication) with registration disabled. Use a
  valid ordinary sign-in code for the same account and test the reverse direction. Verify shared
  limits, attempt counts, the resend cooldown and resend rotation. Reject identity overrides,
  account switching and a verified email change between issuance and submission. An incorrect code
  must leave the valid initiating session and its original freshness intact.
- Verify [session replacement](03-architecture.md#session-replacement) issues a new UUID, token and
  creation time with new rolling, absolute, renewal and freshness deadlines. All API processes must
  reject the old session. Preserve unrelated device sessions and their freshness. Race multiple
  tabs, renewal, sign-out and account recovery. Accept at most one replacement per initiating
  session and never restore revoked access.
- Fail replacement after OTP consumption, including failed invalidation. Verify the code stays
  spent, no replacement cookie is released on failure and unwanted sessions are resolved safely.
  Lose commit acknowledgement or the browser response and verify reconciliation or fresh sign-in
  without automatic replay.
- During interrupted replacement, present a valid but unrelated fresh session. Confirm the pending
  action is discarded. Only a reliably matched replacement may resume confirmation.
- Test the [reauthentication prompt](07-ui-ux.md#reauthentication-prompt) in the production Next.js
  build with local Mailpit, disposable PostgreSQL 19 and all supported browser engines. Cover
  translated messages, keyboard navigation, focus restoration, account switching and cancellation
  before issuance, after issuance or an incorrect code, during verification and after replacement.
  Check cleared inputs, unchanged shared OTP state on close, retained committed replacements and
  repeated typed confirmation. Never submit the protected action automatically.
- With both `Dialog` and `AlertDialog` open, delay session verification, interrupt reauthentication,
  simulate an outage, invalidate the session and switch accounts. Verify immediate concealment,
  interactive recovery controls and visible focus after dismissal. Late responses must neither
  restore private data nor reopen dismissed dialogs or resume cancelled actions.
- Test the [authentication boundary](07-ui-ux.md#authentication-boundary) with an unsaved workspace
  name. Interrupt verification, select **Try again** and confirm the same session. Verify the draft
  survives without reload, renewal or submission. Check the cooldown, focus restoration without
  scrolling, deliberate focus changes and cleanup on invalidation or account switch. Separately
  verify that retrying an initial page load failure reloads the page.
- Exercise [guarded account lookup](03-architecture.md#guarded-account-lookup) through Fastify,
  Drizzle and Postgres.js. Test missing, unknown or lost operation context after consumption before
  lookup and after lookup before insertion. Reject without ordinary sign-in fallback, account
  disclosure, a replacement cookie or reuse of the consumed code.
- Reject deleted, unverified, ambiguous, mismatched and incomplete identities. Change email
  ownership or verification status between lookup and locked replacement. Verify no unintended
  promotion, linked-account removal or unrelated session revocation.
- Test issuance, resend, session reads and other supported operations with registration disabled.
  With registration closed, verify initial owner first sign-in and ordinary existing-user sign-in.
  Race ordinary sign-in and reauthentication for the same account. Verify isolated contexts,
  unchanged attempt limits and the shared resend cooldown.
- Verify replacement insertion and conditional deletion share one transaction and connection. Reject
  duplicate session creation. Require independent proof of exactly one guarded commit. Test expiry
  while waiting for locks.
- Interrupt the response after commit and verify cookie suppression. Exercise targeted cleanup and
  cleanup failure. Verify undelivered sessions appear in session management, support individual and
  global revocation and are invalidated by account recovery. Test expiry and scheduled cleanup.
  Verify the old credential cannot retrieve or revoke the new session and diagnostics contain no
  credentials.
- Commit replacement before sign-out with the old cookie. Delay sign-in, replacement and renewal
  responses until after revocation or another account signs in. Repeat without browser coordination.
  Verify recovery validates the cookie the browser actually sends and delayed responses cannot
  restore revoked access. Repeat affected tests after Drizzle ORM, Postgres.js and Node.js upgrades.
- Remove permissions or modify the resource while the prompt is open. Verify no protected action
  runs automatically. Recheck permissions, resource state, freshness and confirmations on explicit
  resubmission.
- Test [browser authentication responses](08-security.md#browser-authentication-responses) through
  separate API processes. Check OTP sign-in, current session, session lists and errors against the
  field allowlists. Verify multiple cookie updates survive filtering. Confirm no unfiltered route is
  exposed and no raw token appears in JSON or JavaScript-managed storage. Repeat for new flows.
- Test [individual revocation](08-security.md#individual-session-revocation) with two signed-in
  browser contexts. Revoke the second session from the first. With its original cookie still
  present, the second context must lose access on its next protected request. Confirm the first
  session still works. Reject another user's session UUID and verify that user's session remains
  active.
- Check [session details](07-ui-ux.md#personal-security-activity) with IPv6 and missing IP
  addresses. Verify sign-in and expiry remain in UTC after changing the workspace time zone.
- Verify the active session list, current-session indicator and device confirmation. Race reciprocal
  revocations on disposable PostgreSQL 19. Check user-first locking, ascending session UUID order
  and revalidation after lock waits, including expiry and replacement. Reject self-targeting and
  return the same error for missing and inaccessible targets. Verify the initiating cookie and
  unrelated sessions survive success, rollback, outage and lost acknowledgement.
- Test [session credential generation and validation](08-security.md#session-token-storage) with
  synthetic values. Verify 32 random bytes, 43 Base64url characters without padding and SHA-256 over
  the original bytes. Reject incorrect lengths, padding, whitespace, ordinary Base64 symbols,
  nonzero unused trailing bits and UUIDs before any session query. Verify that even a correctly
  encoded digest cannot authenticate as the corresponding token.
- Verify the generated migration and strict Drizzle types for
  [`token_digest`](03-architecture.md#sessions). Round-trip a deterministic 32-byte value with zero
  and high bytes through Postgres.js on disposable PostgreSQL. Reject null, duplicate, 31-byte and
  33-byte digests. Check the unique lookup index and absence of a duplicate index. Verify no raw
  token is stored and general queries and response schemas omit the digest.
- Withhold credentials on rollback or uncertain commit. Verify renewal and cookie-only recovery
  preserve the browser-supplied token and cannot reconstruct it without the original cookie. Verify
  replacement generates a new token and digest and invalidates the original across API processes.
- Test [session token safeguards](08-security.md#session-token-storage) over HTTPS. Inspect
  [session cookies](08-security.md#session-cookies) on sign-in and renewal in local HTTP development
  and HTTPS production. Verify the exact cookie name in each environment, including lookup and
  removal on sign-out. Verify the environment-specific Secure flag, HttpOnly, SameSite=Lax, Path=/
  and absence of Domain, Partitioned and signatures. Verify host isolation across sibling and child
  subdomains. Check invalid cookies cannot authorize mutations and multiple upstream `Set-Cookie`
  headers stay separate. Reject the development cookie in production. Check application and database
  logs and diagnostics for tokens, digests, cookies, SQL and sensitive parameters. Check every
  browser response for digests and credentials outside the designated cookie. Verify account
  recovery invalidates every session.
- Exercise [session cookie validation](08-security.md#session-cookies) end to end in a production
  Next.js build. Verify Proxy matcher coverage for every authentication entry point. Exercise real
  Server Action forwarding, Route Handlers and direct Fastify requests. Repeat through the
  production reverse proxy before deployment.
- Send identical and conflicting session cookies in both orders, in one `Cookie` header and across
  multiple headers. [Node.js](https://nodejs.org/api/http.html#messageheaders) joins incoming cookie
  fields with a semicolon and a space. Verify duplicate rejection before parsed cookie access or
  forwarding, malformed token rejection before decoding and independent Fastify rejection before
  authentication queries. Confirm unrelated cookies do not affect a valid request. Check diagnostics
  and error responses for leaked cookie values.
- Exercise cookie issuance, lookup, renewal, recovery and deletion in Chromium, Firefox and WebKit.
  Verify isolation between `taskimum.localhost`, `test.taskimum.localhost` and Mailpit. Keep
  [Playwright's production build](#browser-test-servers) working over test HTTP. Verify HTTPS behind
  the intended reverse proxy and reject deployed production configurations using HTTP.
- Test [CSRF checks](08-security.md#csrf-protection) through the full browser, Next.js and Fastify
  path, including legitimate Server Actions and both renewal modes. Reject missing, null, malformed,
  duplicate, ambiguous or mismatched origins. Vary scheme, host and port. Verify forwarding
  preserves the validated origin, ignores client overrides and Fastify independently rejects invalid
  origins. Cover absent and valid Fetch Metadata, and reject all present values except `same-origin`
  for mutations. Reject renewal without JSON or the required custom header.
- Verify rejected requests and safe methods cannot send codes, mutate application or authentication
  state or change cookies, including through fallback cleanup.
- Test [sign-out](08-security.md#sign-out) with
  [controlled interruptions](#database-cancellation-tests). Confirm preliminary lookup skips renewal
  even when due. Cover expired sessions, missing or invalid cookies, already absent sessions and
  repeated requests. A matching committed deletion must skip the confirmation query. Verify
  reconciliation uses both original IDs on the primary. After confirmed revocation, every API
  process must reject the session even after concurrent renewal or a delayed renewal response.
- Fail the preliminary lookup, deletion and confirmation independently. Test unavailable PostgreSQL
  and a lost acknowledgement with and without subsequent proof of absence. Read from a separate
  connection while deletion remains uncommitted. A visible active row must yield `unconfirmed` until
  the transaction resolves. Require definitive deletion failure and confirmed activity for
  `failure`. Check event recording, no automatic deletion retry, appropriate Problem Details status
  and [sanitized logging](08-security.md#authentication-logging) across API processes.
- For both current-session and account-wide sign-out, check separate removal headers and
  non-cacheable responses including errors. Test Next.js fallback with Fastify unavailable or
  removal headers missing, including production prefixes, cookie scope and preservation of unrelated
  cookies. Invalid origins, failed CSRF checks and GET requests must never trigger cleanup. Verify
  [warnings](07-ui-ux.md#session-expiry-and-sign-out), private state removal across tabs and browser
  history, and no local success on a lost response.
- Test explicit local sign-out POST with malformed and duplicate credentials. Verify origin and CSRF
  rejection, GET and unrelated actions cannot clear cookies. Confirm the permitted path clears only
  known authentication cookies, forwards no ambiguous credential, performs no authenticated database
  mutation and reports no confirmed server revocation.
- Race both sign-out operations and individual revocation with renewal, replacement and sign-in.
  Lose the account-wide commit acknowledgement. Independently remove the initiating session or
  advance the account version. Neither observation proves account-wide success. Check sanitized
  operational warnings for unresolved account-wide and individual outcomes and no invented event.
- Exercise [cross-tab coordination](03-architecture.md#cross-tab-authentication) with a production
  Next.js build in all supported browser engines. Inspect notification types and exclude private
  data. Check channel closure on unmount, immediate local cleanup and correct behavior without
  messaging, without Web Locks and with suspended or unresponsive tabs.
- Test required boundary and authenticated session access, optional recovery review and valid
  context reads. Check subscription replacement, stale cleanup, unknown signals, unavailable
  messaging and temporary sender cleanup after both successful and failed sends.
- Hide the tab again while a verification waits for an earlier request. Complete that request while
  hidden. Require no new lookup or renewal until return, then one fresh read and no disclosure
  before confirmation. Also exercise permission loss during recursive coordination.
- Without JavaScript, require a neutral status and no private profile markup. Keep public sign-in
  and recovery forms inert until hydration. Delay scripts on a hidden profile, replace the shared
  cookie without messaging and confirm the switch independently. Return before hydration and detect
  even temporary disclosure through the pending lookup. Verify redirection on mismatch. For an
  initial outage, keep private children unmounted through cooldown and explicit retry.
- In all four browser projects, use disposable sessions without OTP issuance. Hold a session read
  across a hide and return, then hold the next read. Check for even a temporary reveal. Cover stale
  success, 401, account mismatch and outage responses, repeated visibility changes, initial hidden
  loading, overlapping renewal and an active cooldown. Verify serialization, draft preservation,
  dialog dismissal and focus restoration. Only a current check may confirm a session or redirect.
- Test unsaved edits, cancellation, account-wide confirmation and the general warning about other
  tabs. Verify no silent save, automatic submission or loss of unrelated preferences. Check
  translated warnings for each outcome. Interrupt sign-out and require deliberate recovery without
  replay. Deliver a delayed response after account switching. Test Back and Forward restoration
  during slow or unavailable validation. Verify no flash of previous-account data, automatic renewal
  or polling.
- Verify [both IP columns](03-architecture.md#ip-address-columns) round-trip IPv4 and IPv6 through
  Drizzle. Test empty-string normalization, missing values and rejection of client writes. Verify
  direct database writes reject malformed addresses and ranges such as IPv4 /24 and IPv6 /64.
- Test [client IP handling](08-security.md#client-ip-handling) through Next.js and Fastify. Verify
  fixed loopback behavior in development and Playwright production builds. Use controlled fixtures
  for distinct client addresses. Across independent API processes, verify separate clients have
  independent budgets, compressed and expanded IPv6 share one budget and IPv4-mapped IPv6 shares its
  IPv4 budget. Separate ordinary OTP, recovery and owner CLI accounting.
- Verify the proxy replaces forged values. Reject identical and conflicting duplicates on trusted
  hops and every invalid format. Test unexpected direct access. Missing or invalid trusted IPs must
  give 503 before dependent issuance or accounting writes, without fallback or sensitive
  diagnostics. Exercise the production address path with synthetic headers. Compare verification and
  accounting rows before and after rejection and check for zero deliveries. Keep synthetic
  addresses, forwarding headers and raw user agents out of captured logs. Repeat with the deployed
  proxy chain before public access.
- Verify the full sign-in IP survives renewal, unavailable optional addresses remain null and
  spoofed headers cannot change stored addresses.
- Verify database-generated event IDs and timestamps, server-generated request IDs when available
  and nulls for unavailable optional fields. Test backend validation and database constraints. Cover
  all [security event types and outcomes](08-security.md#security-event-types-and-outcomes). Reject
  unknown values, distinguish incorrect sign-in codes from rate limits and verify translated
  descriptions.
- Verify all four [sign-out outcomes](08-security.md#sign-out) with SQL `NULL` metadata. Reject
  `unconfirmed` for every other event type in both backend validation and PostgreSQL. Verify missing
  or invalid cookies never produce a successful revocation event. Check the original verified user
  ID and translated [personal activity](07-ui-ux.md#personal-security-activity). When identity is
  unverified, assert a null user ID and exclusion from personal activity.
- Exercise [sign-out event persistence](08-security.md#sign-out-event-persistence) with insertion
  failure after both confirmed revocation and confirmed failure. Test unconfirmed revocation with
  storage available and unavailable, a lost insert acknowledgement and insufficient remaining time.
  Verify the established outcome and cookie cleanup are unaffected, no uncertain insert is replayed
  and every failed or skipped attempt emits only the approved warning fields.
- Test [security events](08-security.md#security-events) for coverage, secret exclusion, user
  isolation and repeated failures. Verify that each success and permitted incorrect code is
  recorded. Test independent IP windows, suppression without extending the window, logging at the
  15-minute boundary and unchanged authentication limits. Verify automatic removal without another
  request, bounded cache size under many distinct IPs and an empty cache after restart. Verify
  [event records](03-architecture.md#security-events) reject updates. Test the
  [runtime grants](04-configuration.md#postgresql-roles), including denial of `UPDATE` and
  `TRUNCATE`. Verify workspace administrators cannot read activity belonging to other users, the
  owner UI has no unrestricted log view and only scheduled cleanup deletes expired events. Test a
  successful registration mode change with both modes. Reject missing or extra keys, invalid or
  mismatched modes and non-null metadata for any other event or outcome. Confirm sign-out,
  revocation and expiry cleanup remove session IPs without removing events. Test that permanent
  account deletion leaves the event and original UUID unchanged. Verify a new account using the same
  email cannot read the previous history. Test successful sign-ins and failed authenticated actions
  with the verified ID. For incorrect codes and rate limits during ordinary sign-in, verify a null
  user ID and exclusion from personal activity even for a registered email. Verify renewal preserves
  the original device and IP address and creates no security event. Reject client-supplied
  attribution and names or emails in metadata. Test
  [`SECURITY_EVENT_RETENTION_DAYS`](04-configuration.md#api-variables-from-planning) with omission
  (30 days) and both endpoints (1 and 365). Verify startup rejects blank, nonnumeric, fractional,
  zero, negative and above-limit values. Exercise daily cleanup before and after the default and
  configured cutoffs measured from event time.
- Verify [reauthentication event attribution](08-security.md#security-events) for incorrect codes
  and rate limits on code requests and confirmations. Check the initiating user's activity and a
  second account's activity. Reject stale or missing sessions without assigning an actor. Verify an
  early rate limit stays anonymous even with a valid cookie. Check shared IP suppression in both
  orders across ordinary sign-in and reauthentication.
- Test the [personal activity API](03-architecture.md#personal-security-activity) with a valid
  session older than 15 minutes and no OTP. Reject expired and revoked sessions, query parameters
  and client-supplied user IDs. Verify `Cache-Control: no-store`, generated contracts, the six
  allowed event fields and `retentionDays` even with an empty array. Exclude identifiers and raw
  metadata.
- Mix more than 10 eligible events with newer unattributed events and another user's events. Verify
  the latest 10 eligible events, breaking timestamp ties by descending ID across the limit. With
  cleanup overdue, test just before, exactly at and just after the
  [retention cutoff](03-architecture.md#security-events), including a daylight saving transition.
  During database integration testing,
  [inspect the query plan](https://www.postgresql.org/docs/19/using-explain.html) and measure
  execution time with representative data and tied timestamps using the existing index.
- Revoke a session from a different device. Verify **Revoked from** describes the initiating device.
  Test missing device labels and the owner recovery CLI's missing device and IP address.
- Verify the visible limit and retention text for 1, 30 and 365 days. Check translated actions and
  outcomes, missing IP addresses and UTC timestamps in a non-UTC browser.
- Test [activity refresh and retry](07-ui-ux.md#personal-security-activity) in Chromium, Firefox,
  WebKit and emulated mobile Chrome. Save an appearance change while the panel stays mounted. Verify
  that updated events, an empty list and a load failure each replace the previous result. Test
  failed and successful inline retries. Keep session controls usable throughout.
- Control completion order in a deterministic test. A late retry must not replace refreshed
  activity. If a refresh fails during retry A, verify **Try again** is immediately enabled. Complete
  A and check the new error remains. Repeat with retry B started before A completes. Verify A cannot
  clear B's pending state or change the error. Complete B successfully and check that its activity
  appears. Avoid timing assumptions about overlapping requests because
  [Next.js dispatches Server Functions sequentially](https://nextjs.org/docs/app/getting-started/mutating-data).
- Test [user-agent privacy](08-security.md#user-agent-privacy) across session creation, renewal,
  security events and logging. Check a synthetic version, model and marker independently in stored
  records, API responses and captured logs, including a successful sign-in. Report only whether each
  check passed. Verify no raw user-agent headers persist. Test overlapping identifiers (Edge, Chrome
  and Safari, Android and Linux), partial matches and allowlisted output only. Missing, malformed or
  unrecognized headers must not block sign-in or change permissions. Check the fallback label in
  both lists and test [both family columns](03-architecture.md#device-labels) in both tables for
  nulls, trimming, empty values, lengths 1, 64 and 65 and rejected client writes.
- Test [scheduled cleanup](08-security.md#scheduled-cleanup) after successful startup, after
  downtime and at each instance's 24-hour interval. A failed startup must never start cleanup. Allow
  sequential runs from staggered starts. Hold a run open through its last operation and verify that
  local ticks and competing instances skip without waiting or overlapping.
- Delay a timer beyond 24 hours. Verify expired sessions and codes already fail and expired events
  stay hidden. Check cutoff boundaries and preservation of active records. Verify all cleanup
  statements use one Read Committed transaction on one connection with the runtime grants. Fail the
  last operation and check full rollback, lock release, sanitized logging and success on the next
  scheduled run. Check lock release after commit too. During shutdown, verify that no new runs start
  and active cleanup finishes before the database pool closes.
- Exercise the [cleanup budget](04-configuration.md#cleanup-timeouts) with lock waits, slow
  statements and several individually fast statements that exhaust the cumulative budget. Verify
  time remains for commit or rollback, no zero timeout is sent and pooled connections regain their
  ordinary limits. Measure pool wait, execution time, total elapsed time, shutdown delay and sign-in
  latency under representative load and with a backlog after downtime.
- Force lock waits on
  [session creation and replacement](03-architecture.md#session-creation-and-account-wide-revocation).
  Verify both initial timestamps match the same post-lock instant and that all three deadlines use
  it.
- Verify [session mappings](03-architecture.md#sessions) with multiple sessions for one user, null
  metadata, required fields, user references, expiration and timestamps. Permanently delete a test
  user and verify all their sessions disappear while sessions belonging to other users remain
  intact.
- Verify [user fields](03-architecture.md#users) through Fastify, Drizzle and PostgreSQL. Check
  required fields, email uniqueness, verification and avatar defaults, and timestamp behavior on
  profile changes.
- Before M8 GitHub sign-in, test [OAuth token handling](08-security.md#oauth-token-storage) for
  first sign-in, linking and repeat sign-in. Verify requested and granted scopes, persistent
  identity, absence of unnecessary tokens and encryption of each required token at rest. Test null
  and empty values, exact token round trips, documented length boundaries, missing and invalid
  expirations, rejection of expired credentials and client writes, and token exclusion from
  responses, logs and frontend configuration.
- At M8, test [provider identifiers](03-architecture.md#accounts) for missing, empty and
  whitespace-only values, including direct database writes. Reject client overrides and unconfigured
  providers. Verify exact casing, provider-specific format and length boundaries, and stable GitHub
  identity after a username change.
- At M8, verify PostgreSQL UUIDv7 generation and test
  [provider account uniqueness](03-architecture.md#accounts) with concurrent link attempts. Reject
  one provider identity linked to different users and two identities from the same provider linked
  to one user. Allow the same external ID across distinct providers. Permanently delete a test user
  and verify all their local provider links are removed while other users retain theirs.
- Verify the passwordless flows for initial owner sign-in with an unverified email, OTP signup,
  repeat sign-in and recovery. Confirm there is no password storage or route to create, reset or
  sign in with a password.
- Exercise the [authentication tables](03-architecture.md#authentication-tables) against disposable
  PostgreSQL. Check UUIDv7 generation on all seven non-singleton authentication tables and fixed
  keys on both singletons. Exercise OTP verification, sign-in, session lookup and sign-out. Reject
  client-supplied verification IDs and check that logs and public responses omit stored IDs.
- Test [email changes](08-security.md#email-changes) for regular users and the owner. Reject
  skipped, invalid or reused codes without changing the address. After success, verify all sessions
  are invalid, including the initiating session, fresh sign-in works with the new address, the
  previous address receives a notification and the security log records the event.
- Test [owner account protection](08-security.md#owner-account-protection) through direct API
  requests. Verify rejected actions leave the account active with ownership intact. Check that
  profile edits, verified email changes and signing out everywhere preserve ownership.
- Test [owner recovery](08-security.md#application-owner-recovery) with an occupied email, invalid
  code and cancelled confirmation. Each must leave the account unchanged. Verify successful recovery
  preserves identity, ownership and data, invalidates sessions and recovery codes, notifies the old
  address and creates a security log entry. Confirm no public recovery route exists for ownership.
- Verify concurrent setup leaves exactly one
  [application settings](03-architecture.md#application-settings) row. Verify the default ID is `1`
  and PostgreSQL rejects any other ID, a second row and deletion of the referenced owner. Run setup
  as [the API role](04-configuration.md#postgresql-roles) and verify database defaults. Test
  effective read, insert and update permissions for every column, including rejected writes. Verify
  deletion and truncation fail.
- Test [timestamp behavior](05-coding-conventions.md#postgresql) on application settings. Verify
  both timestamps match on insert. Change the mode in a later transaction and check only
  `updated_at` changes. Save the same mode and restart the API to confirm both timestamps remain
  unchanged.
- Test [initial owner setup](08-security.md#initial-application-owner) with concurrent starts and
  registration disabled. Verify owner OTP sign-in, blocked public signup, no first-registrant
  promotion and all six startup cases in development and production. Check that failures prevent
  listening, removal is silent and a changed value warns without logging either email or changing
  ownership.
- Race matching and different owner addresses. Verify the first committed owner wins, with a
  separate initialization read after the advisory lock. Test lock timeout, inconsistent state, setup
  rollback and successful restart. Verify exactly one unverified owner, one UTC workspace and one
  settings row without a session. Fail first session creation and verify email verification and both
  sign-in timestamps roll back. Complete a fresh sign-in and verify all three fields commit with the
  session.
- Verify inferred TypeScript types for the
  [registration mode enum](03-architecture.md#application-settings) accept only supported values.
  Reconsider the enum if inference produces unrestricted `string`. Test database rejection of null,
  omitted and unknown modes. Verify `invitation-only` is rejected before the M8 migration and
  accepted afterward.
- Test [registration](08-security.md#registration) defaults, explicit initial values and rejection
  of unsupported modes. Verify that owner changes survive restarts and redeployments with the
  variable removed or set to a different supported value.
- Verify each API process can validate sessions and OTP digests created by another process. Check
  that changing modes preserves shared rate limits. Verify all eight
  [eligibility combinations](08-security.md#registration), including registration for the initial
  owner. Compare issuance, suppression, generic responses, accounting and capacity. Check that
  responses and registration rejections hide account existence.
- Exercise all public user creation paths with
  [registration transactions](03-architecture.md#authentication-transactions). Verify schema
  compatibility, reuse of the same connection and rollback on failure.
- Race signup against disabling registration across two API instances with independently controlled
  connections to disposable PostgreSQL. Force both [commit orders](08-security.md#registration).
  Verify the lock and `users` insert share a connection and transaction, and the lock lasts until
  commit or rollback. Confirm different users can register concurrently and simultaneous attempts
  for one identity create at most one user.
- Test the [registration pair](03-architecture.md#otp-coordination). Reject either field alone and
  populated pairs outside `email` in PostgreSQL. Check the new column's runtime update grant and
  startup verification. Exercise the
  [migration](10-development-workflow.md#registration-deadline-migration) with a paused
  registration. Verify the drain finishes before conversion, live matching expiries copy exactly,
  expired and unmatched pairs clear, histories survive and a failed migration rolls back.
- Verify issuance and accepted resends store the exact OTP expiry. Only successful matching
  consumption replaces it with a 45-second deadline. Roll back a failed pair update with the OTP
  deletion. Preserve the pair through unrelated accounting updates. Reject missing or mismatched
  identifiers and identifier-only requests. Race rotation and accepted resends against registration.
  Require a fresh code after invalidation.
- Pause after consumption commits and before registration locks the accounting row. Run cleanup,
  resume the valid signup and verify account and workspace creation succeed and clear both fields.
  Abandon a separate attempt. At expiry, verify cleanup clears both fields, preserves live counters
  and deletes the row once inactive. Also preserve a live pair with empty histories.
- Test the [handoff deadline](03-architecture.md#public-registration) immediately before, exactly at
  and after expiry, including expiry while waiting for either lock. Only the first case can succeed.
  Simulate 40 seconds spent on consumption and verify at most five seconds remain in the original
  HTTP budget.
- Claim, release, delete and recreate accounts between issuance, consumption and registration.
  Reject stale attempts even if the address becomes available again. Race opposing email changes and
  verify both addresses lock in the [same order](03-architecture.md#identity-lock-order). Verify
  atomic identifier invalidation and rollback with unchanged accounting.
- Revoke all sessions or recover the account between registration and first session insertion.
  Verify comparison with the original returned UUID and version blocks stale session creation. Fail
  registration after OTP consumption and lose commit acknowledgements. Verify no automatic replay,
  code reuse or premature credential release.
- Change mode between selection and insertion. Test missing settings, lookup failure, lock timeout
  and failed insertion. Verify rejected registrations create no user or session. Confirm existing
  users can still sign in when only the mode lookup fails. Fail session creation after user creation
  and verify the committed user remains without a usable session or automatic OTP or write replay.
  Confirm a fresh sign-in succeeds.
- Request a signup code while registration is open, disable registration on another API instance and
  verify the pending signup fails immediately without restarting. Reopen registration and verify the
  consumed code cannot be reused. Confirm existing users can sign in while registration is disabled
  and the security log records the actor and both modes.
- Repeat registration and transaction tests on relevant database and dependency upgrades.
- Verify owner-only [administration](07-ui-ux.md#settings-and-administration) navigation and the
  `/admin` redirect to `/admin/about`. Test both pages and all three
  [administration endpoints](03-architecture.md#administration-contracts) as the owner before and
  after onboarding, other users, workspace owners, anonymous visitors and agents. Verify that
  application ownership alone cannot read another user's private tasks.
- Check generated contracts, exact response fields and `Cache-Control: no-store`. Reject extra
  fields, query parameters, incomplete mode pairs, unsupported modes and client-supplied modes on
  public signup requests. Verify the owner can propose either supported mode through PATCH.
- Test independent [build commits](04-configuration.md#build-commit) with different mixed-case SHAs,
  omitted and blank values, invalid lengths and non-hexadecimal characters. Verify the
  [About page](07-ui-ux.md#administration-about-page) displays and copies the version and each
  available 12-character ID. Check **Unavailable** has no copy action and the full SHAs stay
  private.
- Exercise [registration settings](07-ui-ux.md#administration-registration-page) with the keyboard.
  Verify descriptions, unsaved navigation warnings, cancellation and explicit saving. Cross the
  15-minute boundary while waiting for a lock. Verify OTP confirmation leaves the mode unchanged
  until another explicit save. Switch to a regular account with an unsaved selection and check that
  the private form disappears without submitting the draft. Revoke the initiating session during a
  lock wait and verify the save fails without changing the mode.
- Have two tabs load `open` and submit `disabled`. Expect one HTTP 200 and one HTTP 409, even though
  the second request asks for the saved mode. Preserve the selection, explain the conflict and show
  the current mode without retrying. With all three modes equal, expect HTTP 200, no write,
  unchanged `updated_at` and no event.
- Verify each mode change commits exactly one success event with the verified actor and both modes.
  Force event insertion to fail and verify both the mode and `updated_at` roll back. Race signup
  against disabling registration in both lock orders and check the
  [registration rules](08-security.md#registration).

Verify the default workspace name and allow duplicate workspace names across accounts. Test
[workspace and project names](06-product-requirements.md#workspaces-and-projects) at creation and
rename for trimming, lengths 1 and 100, Unicode and emoji. Verify the frontend and backend each
count a letter with a combining accent, a flag emoji and a joined family emoji as one character,
including at the length limit. Reject empty or whitespace-only names, 101 characters, line breaks
and control characters. In both frontend and backend, use names within the character limit to test
the [UTF-8 size limit](03-architecture.md#workspace-and-project-names). Accept 2,047 and 2,048
bytes. Reject 2,049 bytes before grapheme counting. Verify a clear error for each limit and no
truncation.

Verify registration saves the [browser time zone](03-architecture.md#workspace-time-zone) when it
differs from the server time zone and uses `UTC` for missing or unsupported values. Confirm a later
browser time zone change leaves the workspace unchanged. Test owner updates with `Asia/Jerusalem`,
`Etc/GMT+2` and `UTC`. Verify unknown names, `+02:00`, `+0200` and `+02` produce a validation
message without changing the saved value. Reject changes by other users.

Check all three [workspace contracts](03-architecture.md#workspace-settings) against the generated
types and exact response fields. Reject malformed slugs, query parameters, empty updates, nulls,
extra fields and incomplete pairs. Reject control characters even at the edges of a name. Verify a
trimmed name that matches the saved value returns 200 without a write. Repeat with a stale original
and expect 409 even when the proposed value matches the stored one. Check `CONFLICT` and one
`FIELD_CONFLICT` entry per affected field. Verify a fresh authorized read supplies the current
values and ordinary validation errors retain their existing format.

Test [workspace authorization](08-security.md#workspace-authorization) through Fastify directly and
in the browser with an application owner and two regular users. Each can read and update only their
own workspace. Compare denied and unknown slug responses for equivalent 404 errors without ownership
details, including on stale edits. Verify other accounts' rows stay unchanged. Check missing,
expired and revoked sessions, incomplete onboarding, unavailable authentication and failed origin
checks against the [workspace contracts](03-architecture.md#workspace-settings).

Race saves with revocation in both lock orders and expire sessions during lock waits. Verify
authorization precedes conflict reporting. Switch accounts with pending reads, saves and conflicts.
Reject stale forms and verify delayed responses cannot restore private data. Check the web API
client retains allowed validation and conflict details and discards unexpected fields and codes.

Test [workspace settings](07-ui-ux.md#workspace-settings) with a valid owner session older than 15
minutes. Verify **Save changes** is disabled until the form changes. Check local cancellation,
unsaved changes warnings and confirmation without navigation. Submit one invalid field alongside a
valid change and verify neither is saved. Edit different fields in two tabs and verify the second
save returns and displays both changes.

Delay the save response in a browser test. Verify both submitted values arrive intact, both fields
and **Cancel** are disabled and a duplicate submission is blocked. Check visible keyboard focus,
restored controls after success and failure, and draft preservation on failure. Move focus outside
the form while waiting and verify the response leaves it there.

Race edits to one field and then both. Verify HTTP 409 preserves the entire draft and neither choice
writes data. Mix **Use saved value** and **Keep my change** across fields. Block saving until every
conflict is resolved. When no edits remain, verify the form sends no empty PATCH. Change a resolved
field in another tab before saving again and expect another conflict. Also submit edits to both
fields, trigger a name conflict and change the saved time zone before the fresh read. Resolving the
name alone must leave the time zone change detectable on resubmission.

Check a returned time zone absent from the initial options after a save and after repeated
conflicts. Verify exact identifiers, no duplicates and correct cancellation after either time zone
choice. Resolve both fields independently by keyboard. Check that both named groups expose both
actions, the conflict is announced once and focus returns to the affected control without opening
the selector. Switch accounts during the authorized conflict read and discard the delayed result.

Verify PostgreSQL generates the
[workspace ID and timestamps](03-architecture.md#workspace-ids-and-timestamps) on insert. Check for
UUIDv7. A rename must preserve `id` and `created_at` and update `updated_at`. Saving the same name,
restarting the backend and creating or editing tasks must leave both workspace timestamps unchanged.

Verify registration creates one directly owned personal workspace per account with the approved
defaults and no membership row. Fail workspace creation and confirm the user insert rolls back. Fail
session creation after registration and confirm both rows survive. Test fresh sign-in and concurrent
creation attempts. Confirm PostgreSQL rejects duplicates and permits different owners.

Verify the production build and render the
[All projects empty state](07-ui-ux.md#all-projects-empty-state) as an authenticated user. Check the
heading hierarchy, translated text and decorative icon. Test unbroken 100-character English and
Hebrew workspace names in both themes on narrow screens with enlarged text. Keep the full name and
controls readable without horizontal scrolling.

Verify the All projects page loads the signed-in user's workspace independently of `user.owner`.
Follow **Workspace settings** by keyboard and verify the URL uses that workspace's slug. Check the
link is absent when the workspace is unavailable. With a missing personal workspace, verify
workspace operations fail with a clear message and a sanitized warning. Confirm the workspace stays
missing, the session stays valid and account security settings and sign-out remain available.

Test the [unique index](03-architecture.md#project-name-uniqueness) with concurrent equivalent names
in one workspace. Only one insert may succeed. Check final comparison values at 2,047, 2,048 and
2,049 UTF-8 bytes with valid input sizes. Reject only the oversized value.

Test [key suggestions](06-product-requirements.md#workspaces-and-projects) with `Taskimum` → `TAS`,
`AI` → `AI`, `Mobile Application` → `MA`, `מערכת ניהול` → `PRJ` and a name with more than ten
initials. Expect `WEB3` when `WEB` and `WEB2` are taken. For `ABCDEFGHIJ`, verify `ABCDEFGHI2` and
then `ABCDEFGH10` when suffixes 2–9 are taken. Verify manual keys survive name changes without
truncation.

Test [reservation foreign keys](03-architecture.md#project-key-reservations). Reject reservations
for missing workspaces and projects whose key is unreserved or reserved only in another workspace.
Reject deletion of a referenced reservation. After deleting the last project, verify the remaining
reservation still blocks workspace deletion.

Test [permanent project deletion](06-product-requirements.md#permanent-project-deletion). Reject
direct project deletion while tasks remain. Also test a project whose only dependency is an active
or archived [idea](03-architecture.md#idea-storage). Verify that archiving and restoring a project
preserves its ideas and deleting one idea preserves linked tasks. Reject non-owners, unarchived
projects and incorrect name confirmation. Verify the preview includes documents, milestones,
archived tasks and both active and archived ideas. Confirm one approval removes all project tasks,
subtasks, ideas, milestones and documents without affecting other projects or external repositories.
Force failures after deleting tasks, ideas, milestones and documents in separate tests and verify
full rollback.

Verify [task sorting](06-product-requirements.md#task-sorting) defaults to most recently updated
first. For creation and update time, verify newest first by default and oldest first on reversal.
Include identical timestamps across page boundaries. Check that task numbers follow the selected
direction and that reversing the sort exactly reverses the full unchanged list without skips or
duplicates.

Test both priority orders with No priority last. When selecting due date sorting, verify earliest
first by default and latest first on reversal. Mix statuses and priorities across calendar dates and
verify undated tasks remain last in both directions. For both sorts, test ties across page
boundaries, including undated tasks, with different and identical update times. With unchanged
project data, verify the highest task number wins the final tie and pagination skips or repeats no
tasks.

Verify [task priority](03-architecture.md#task-priority) defaults to `none` when omitted on
creation. Test all five values on creation and edit, including clearing an assigned priority. Verify
the API returns `none` after clearing. Reject null and unknown values. Confirm inferred TypeScript
types preserve all five literals.

Test [task timestamps](03-architecture.md#task-timestamps) on creation and status changes. For each
status, test all four null and populated combinations of completion and cancellation times on insert
and update. Verify only the matching combination succeeds. Cover reopening, switching between Done
and Canceled, repeated saves, archiving and restoring. Check that unchanged saves preserve all five
timestamps.

Test label creation and renaming at 0, 1, 50 and 51 visible characters. Check 2,048 and 2,049 UTF-8
bytes independently for the name and comparison value. Cover whitespace, internal spaces, emoji,
line breaks and control characters. Preserve display capitalization, reject case and NFC duplicates
in one project and allow reuse across projects.

Test [label constraints and deletion](03-architecture.md#label-constraints-and-deletion). Reject
direct deletion of a project with labels or a label with assignments. Verify permanent task deletion
removes only its assignments and preserves shared labels. Verify the
[confirmation](07-ui-ux.md#label-deletion) counts each task once and includes the archived subset in
the total. Canceling must leave all data unchanged. On confirmation, check that only affected tasks,
including archived ones, receive new modification times and one removal event each. Verify archived
tasks lose the assignment but retain their archive time, status and content. Reject manual label
edits on archived tasks. Force a failure before the final delete and verify rollback of assignments,
timestamps and activity.

Test [repository names](06-product-requirements.md#repository-references) on creation and rename.
Cover trimming, 0, 1, 100 and 101 visible characters, emoji, line breaks and controls. Check 2,048
and 2,049 UTF-8 bytes for both the name and comparison value. Preserve display capitalization.
Reject case and NFC duplicates within a project and allow reuse across projects.

Test [repository URL uniqueness](03-architecture.md#project-repositories) on creation and edit.
Reject duplicates differing only in host case or an explicit default port. Allow different path
case, non-root trailing slashes, `.git` suffixes, reuse across projects and an unchanged URL on the
same record. Race two creates, two URL edits and a create against an edit targeting the same URL
within one project. Verify one succeeds and the other returns HTTP `409` without partial changes.

Test [repository URLs](08-security.md#repository-url-validation) in the UI and API. Cover
surrounding whitespace, arbitrary HTTPS hosts, self-hosted HTTP with a custom port and serialized
sizes of 8,192 and 8,193 UTF-8 bytes. Reject missing URLs, embedded credentials, relative paths and
both SSH address formats. Verify validation sends no requests to the repository host.

Test [project repositories](03-architecture.md#project-repositories) with no references, multiple
references and a self-hosted Git URL. Require a name and URL and allow a missing description.
Associate one task with multiple repositories and one repository with multiple tasks independently
of labels. Reject cross-project assignments. Test repeated and simultaneous assignments of the same
pair. Both requests must succeed with one stored association. A duplicate must leave timestamps and
activity unchanged. Verify removing an assignment preserves both records. Check that manual
assignment and removal each produce one activity event.

Test [repository constraints and deletion](03-architecture.md#repository-constraints-and-deletion).
Reject direct deletion of a project with references or a reference with assignments. Verify
permanent task deletion removes its assignments and preserves shared references. Check confirmation
counts and cancellation. Confirm one removal event and a new modification time per affected task,
including archived tasks. Verify archive time, status, content and unrelated assignments remain
intact. Force a failure before deleting the reference and verify full rollback. Verify removing a
reference preserves tasks and neither reference nor project deletion modifies external repositories.

Test [project labels](03-architecture.md#project-labels) with the default `gray` and a chosen
palette color. Assign several labels to one task and one label to several tasks. Reject
cross-project assignments. Repeat a successful assignment and verify success with unchanged
timestamps and no new activity. Race two assignments of the same label to one task. Verify both
requests succeed with one stored assignment and one activity entry. Verify renames appear
everywhere, removing one assignment preserves the label and deleting a label preserves all tasks and
unrelated assignments.

Verify each qualifying task edit advances `updated_at`, including association changes and link
reordering. Check that views, comment changes, label renames and repeated assignments preserve the
timestamp and default list order. Test that subtask edits and reparenting leave parent timestamps
unchanged while the edited subtask advances.

Verify [task relationship storage](03-architecture.md#task-relationships) from both task views. A
single mutual row must display Related to on both tasks. Creating A Blocks B or B Blocked by A must
produce the same single `blocks` row with A as source and B as target. Reject `blocked_by` as a
stored type. Test duplicate, reversed and concurrent attempts to add a second relationship between
the same tasks. Verify the database generates a UUIDv7 and rejects a second row for the pair even
with reversed IDs or another type. Verify the original survives an implicit replacement attempt and
explicit changes preserve its ID. Test explicit changes between mutual and blocking links in both
directions, including rejection of a change that would create a cycle without losing the original
link.

Test [relationship constraints](03-architecture.md#task-relationships) against missing and
cross-project endpoints, self-links and direct deletion of either referenced task. Archive and
restore each endpoint without losing links. Permanently delete a task with incoming and outgoing
links. Check that all its links disappear, surviving related tasks receive new modification times
and unrelated links remain. Force a failure before deletion and verify rollback restores links,
timestamps and subtask associations.

Test [cycle prevention](03-architecture.md#blocking-cycle-prevention) with self-links, direct and
indirect cycles and paths through Done, Canceled or archived tasks. Verify Related to links do not
count. Check that rejection shows the cycle path and leaves a replaced link intact.

Test [active blockers](06-product-requirements.md#active-blockers) across all statuses, archiving,
restoration, reopening and permanent deletion. With multiple blockers, verify the indicator persists
until the last active one clears. Check
[indicator visibility and restore messaging](07-ui-ux.md#blocked-tasks). Verify blocking alone never
changes status or prevents edits.

Test [relationship timestamps](03-architecture.md#task-timestamps) from both sides. Adding or
removing a related or blocking relationship must advance both timestamps. Repeating the same
relationship, including its inverse representation, must preserve both. Complete and reopen the only
blocker and verify the dependent task changes blocked state without changing its timestamp.

Verify [task status](03-architecture.md#task-status) defaults to Backlog when omitted. Reject null
and unknown values. Test every transition between the six statuses on editable tasks. Verify
archiving and restoring preserve status and inferred TypeScript types include exactly the six
allowed values.

Verify [task type](03-architecture.md#task-types) defaults to General when omitted. Test all 12
values on creation and edit, reject null and unknown values and verify inferred TypeScript types
preserve the exact literals.

Run identical [task title](03-architecture.md#task-titles) and
[idea title](03-architecture.md#idea-storage) cases on creation and edit in the frontend and
backend. Verify identical validation results and preservation of internal spaces. Reject missing,
null, empty, whitespace-only and multiline titles and control characters. Verify trimming, duplicate
titles and Unicode including joined emoji. Test 1, 255 and 256 visible characters and 8,191, 8,192
and 8,193 UTF-8 bytes independently. Reject oversized input without truncation.

Run the task link lifecycle, ordering, concurrent write and security checks below for
[idea links](03-architecture.md#standalone-idea-links) as well. Verify the same URL can appear on
two ideas and a linked task. Deleting one idea must preserve the other records and their links.

Verify [standalone task links](03-architecture.md#standalone-task-links) retain their IDs and saved
order across reloads. Check that unnamed links display the URL and named links display the supplied
name. Verify editing or removing one link preserves the task, its description and other links. Check
that archiving and restoring preserve links and order. Reject links to missing tasks. Verify
permanent deletion cascades only to the deleted task's links, even when another task shares a URL.
Test display name trimming, clearing, whitespace-only input, emoji, line breaks and control
characters. Check 100 versus 101 visible characters and 2,048 versus 2,049 UTF-8 bytes
independently.

Test [link ordering](03-architecture.md#standalone-task-links) per task. Reject negative positions.
Allow identical positions on different tasks. Verify a single-statement swap succeeds and unresolved
duplicates fail at statement end by default. With explicit deferral, test a multi-statement swap and
verify duplicates remaining at commit roll back the entire reorder. Verify appends start at 0, moves
in both directions preserve relative order of unaffected links and deleting the first, middle or
last link leaves no gaps. Test concurrent appends and reorders for consecutive positions and
rollback after a failed reorder.

Race [standalone link writes](03-architecture.md#standalone-task-links) with equivalent URLs on one
task, including two inserts and an insert against an edit. Verify one succeeds and the other returns
HTTP `409` without partial changes. If the first writer rolls back, the waiting writer may proceed.
Verify changing only a display name does not conflict with its own URL.

Test duplicate detection on creation and edit. On the same task, reject `https://EXAMPLE.COM/` after
`https://example.com` even under another display name. Allow differences in scheme, query, fragment
or trailing slash on a non-root path. Verify reuse across tasks and in descriptions.

Test [task link security](08-security.md#task-link-security) in both the UI and direct API requests
for standalone and inline links. Accept valid HTTP and HTTPS URLs. Reject missing URLs. Test
trimming and serialized sizes of 8,191, 8,192 and 8,193 UTF-8 bytes. Include a non-ASCII path that
exceeds the limit only after URL serialization and verify rejection without truncation. Reject
malformed, relative and protocol-relative URLs, embedded credentials and unsupported schemes,
including mixed-case variants. Verify saving and displaying links triggers neither automatic
previews nor server requests to the destination.

Run the following description checks for tasks, ideas and
[milestones](03-architecture.md#milestone-storage) on creation and edit where applicable.

Test [task description validation](08-security.md#task-description-validation) through the API,
including nested content. Round-trip supported formatting and verify HTML and JavaScript examples
render as inert text. Reject unknown nodes or properties, arbitrary styles, executable content and
unsupported embeds or files. Verify clear errors and no partial saves or version changes.

Test [task description limits](03-architecture.md#task-descriptions) in the frontend and backend.
Check 49,999, 50,000 and 50,001 visible characters with JSON below the byte limit. Use
formatting-heavy content below the character limit to test 524,287, 524,288 and 524,289 serialized
UTF-8 bytes. Accept both exact limits. Verify rejection preserves the saved content and version
without truncation.

Test [task descriptions](03-architecture.md#task-descriptions) with omitted and empty content,
formatted content and clearing. Verify SQL `NULL` for empty descriptions, a default version of zero
and rejection of negative versions. Confirm each content change increments the version once.
Unchanged saves, title and status edits, and task priority edits preserve it. Submit competing edits
against the same version and verify the stale edit cannot overwrite the saved content.

Exercise [task description conflicts](07-ui-ux.md#task-description-conflicts) in two tabs. Verify
the conflict message, comparison, copying, canceling discard and confirmed discard. Save a manual
merge successfully. In a separate case, change the saved version again during review and verify the
next conflict preserves the merged draft.

Test [subtask progress](06-product-requirements.md#subtask-progress) with no children, only excluded
children and mixed statuses. Verify one Done, one Todo, one Canceled and one archived Done show 1/2
(50%). Complete the Todo and verify 100% without changing the parent status. Verify recalculation
after reopening, archiving, restoring and detaching subtasks.

Test [task versions](03-architecture.md#task-version) starting at zero and reject negative values.
Check one increment per affected task for multi-field saves, relationship changes and automatic
removals. Unchanged saves, rollbacks and comment operations preserve the version. A priority edit
must not block an independent description save. A changed description increments both counters.

Test the [task deletion dialog](07-ui-ux.md#individual-task-deletion-confirmation) for correct
project and task details, irreversible deletion warning, removed associations, preserved records and
counts, including zero and archived subtasks. Verify initial focus on Cancel, no typing requirement
and cancellation without changes. Block deletion after restoration or permission loss. Test a stale
task version with unchanged counts, then each changed count with a matching version. Preserve the
task and require fresh confirmation for stale details. Editing a comment alone must not invalidate
confirmation.

Test [subtask conversion](03-architecture.md#subtask-storage) in both directions without changing
task IDs or numbers. Reject self-parenting, cross-project parents, nesting under a subtask and
converting a parent with children. Test direct database rejection of missing parents and deletion of
referenced parents. Verify parent deletion detaches surviving subtasks and updates their timestamps.
Include archived subtasks and verify only the parent ID, modification time and general task version
change. Check that the version increments once and the description version stays fixed. Verify
manual edits and reparenting remain blocked until restoration. Force a failure after detachment and
verify rollback restores the parent, links and timestamps. Verify subtask deletion preserves the
parent. Race reciprocal parent assignments and concurrent creation of a second nesting level.
Confirm neither race can commit an invalid hierarchy.

Test [comment validation](06-product-requirements.md#comments-and-activity) on creation and edit for
human and MCP authors. Cover empty and whitespace-only input, trimming, internal line breaks, emoji
and literal HTML and Markdown. Test 1, 10,000 and 10,001 visible characters and 131,071, 131,072 and
131,073 UTF-8 bytes independently. Reject over-limit writes without truncating content or changing a
saved comment.

Test [comment authorship](03-architecture.md#comment-authorship) with a human and two authorized MCP
connections for the same user. Verify all three records identify the same user, only the human
comment has a null connection and the timeline distinguishes the two connections.

At M5.2, verify that [Connected agents](07-ui-ux.md#connected-agents) shows accurate connection
details and users cannot see or revoke another user's connections. Cancel revocation and verify
access remains unchanged. Confirm revocation and verify immediate loss of access and removal of
credentials.

Verify that existing grants cannot be edited in place. Reconnect with fewer projects and read-only
access. Verify the old credentials remain invalid and the new connection cannot access removed
projects or write to retained projects.

Confirm the revoked connection's existing comments retain both IDs and display the
[revoked connection label](07-ui-ux.md#revoked-connection-comments). A replacement with the same
name cannot edit them. The responsible user with project access can still delete them after
confirmation.

Test [comment edit conflicts](07-ui-ux.md#comment-edit-conflicts) in two tabs and with concurrent
requests from the same authorized MCP connection. Verify version zero on creation, rejection of
negative versions and one increment per changed body. Identical saves and metadata edits preserve
the version. For competing edits, verify one wins, REST returns HTTP `409` for the stale write and
MCP reports the conflict. Check draft preservation, comparison, copying, manual resolution and
another conflict during retry.

Test [comment permissions](08-security.md#comment-permissions) through direct backend requests.
Allow edits only by the human author or, for agent comments, the exact originating connection with
current write access. Reject another user, a sibling connection, an agent editing human text and a
human editing agent text. Retest immediately after revocation or loss of write access. Verify
confirmation and cancellation for deletion of personal and agent comments by the responsible user.
Check [comment timestamps](03-architecture.md#task-comment-storage) for human and agent comments.
Verify matching timestamps on creation, then edit the body in a later transaction. Only `updated_at`
should advance and the edited indicator should appear. Before and after a body edit, verify
identical saves and metadata-only changes preserve both timestamps and the indicator state.

Verify that archiving and restoring a task preserves its comments. Check
[confirmation counts](07-ui-ux.md#affected-comment-counts) and actual deletions for tasks and
projects, including archived tasks and comments by the user and AI agents. Include other comments
from other collaborators when shared workspaces are available. Expect no individual comment prompts
or version checks. Preserve comments on unrelated tasks and surviving subtasks. Deleting one comment
must leave its task intact.

Verify that PostgreSQL generates a unique UUIDv7 and sets `created_at` to the transaction start time
for each [activity record](03-architecture.md#task-activity-records) when both fields are omitted.

Verify that creating, editing, archiving and restoring a task each produce one
[activity record](03-architecture.md#task-activity-records) with the corresponding event type.
Verify that PostgreSQL rejects omitted, null and unknown event types.

Verify [activity attribution](03-architecture.md#activity-authorship) for direct actions, AI actions
and automatic subtask detachment. Reject records missing a responsible user. Revoking a connection
and creating another with the same name must preserve both original IDs and show the original
connection as revoked.

Test event payloads in both the application and PostgreSQL. Accept `{}` only for creation, archive
and restore. Accept a valid non-empty object only for updates. Reject missing values, SQL `NULL`,
JSON `null`, arrays and scalars for every event type.

Test [activity transactions](03-architecture.md#task-activity-records) for human, AI and automatic
changes. Force an activity write to fail during a task edit and again after the first entry in a
multi-task label removal. Verify that all affected tasks, timestamps, assignments, the label and
prior activity remain unchanged. Verify that failed task writes and unchanged saves add no activity.

Verify [activity grouping](03-architecture.md#task-activity-records) for human and AI updates.
Changing status and priority in one save produces one entry containing both changes. Changing them
in separate saves produces two entries. Verify that `changes` omits unchanged fields, records the
correct `from` and `to` values for status and priority, and rejects malformed entries before
storage.

Edit the title and description separately and together using distinctive test text. Also clear the
description. Verify that stored activity and timeline entries contain only the `changed: true`
marker for each edited text field, with no old or new text. Include a simultaneous status change and
verify that its values are preserved.

Test label additions, removals and swaps. Check both UUID arrays, including empty sides, and ensure
activity stores no label names. Rename a label and verify earlier entries show its current name.
Delete it and verify the fallback for earlier entries and automatic removals, including on archived
tasks.

Test repository additions, removals and swaps. Verify both UUID arrays, including empty sides, and
the absence of names, URLs and descriptions in stored activity. Check that earlier entries show the
current display name after a rename. Removing a reference must record its ID once per affected task,
including archived tasks, and show the fallback in earlier entries and automatic removals.

Test [activity deletion](03-architecture.md#activity-deletion) with existing history. Archive and
restore must preserve prior entries. Permanently delete a parent and verify its history is gone
while active and archived subtasks retain theirs. Permanently delete a project and verify all its
task activity is gone, including archived task history, while other projects remain unaffected.

Test milestone assignment, reassignment and removal. Verify UUIDs or nulls in `from` and `to`, no
stored titles, current titles after renaming and the deleted-milestone fallback. Deletion must
record one correctly attributed detachment per assigned task, including archived tasks. Fail an
activity write and verify the milestone, assignments, task versions, timestamps and activity all
roll back.

Test attaching, reparenting and detaching. Verify previous and new parent UUIDs or nulls in activity
stored only for the subtask. Check current identifiers and the deleted-task fallback without titles.
Individual parent deletion must record one detachment per surviving subtask, including archived
ones. Rollback must leave no detachment entries.

Test [timeline ordering](07-ui-ux.md#task-timeline-ordering) in all three views with multiple
batches. Verify that the latest batch opens first, earlier entries appear above it without gaps or
duplicates, and edits leave comments in place. Test
[cursor pagination](03-architecture.md#task-timeline-pagination) with 51 entries in batches of 25,
25 and 1. Place entries with identical timestamps across batch boundaries. In All, verify that
changes precede comments. Within each type, verify ascending `id` in both the combined and filtered
views. Add and delete comments between requests, including deleting the cursor entry. Verify that
each remaining earlier entry appears exactly once.

Test [comment deletion conflicts](07-ui-ux.md#comment-deletion-conflicts) for human and agent
comments. Confirm an unchanged version deletes successfully. Edit in another session before
confirmation and verify HTTP `409`, no deletion and a fresh confirmation against the latest version.
Repeat with another edit before retrying. Test prior deletion with timeline refresh and permission
loss without disclosure or deletion.

Verify the [task timeline](03-architecture.md#task-comments-and-activity) with user comments, AI
comments and task changes. All must show each record once for the selected task. Comments and
Changes must each show only their own entries. Confirm editing or deleting a comment leaves existing
activity records unchanged. Test [permanent deletion](03-architecture.md#comment-deletion) for human
and AI comments. Verify the row is gone, All and Comments show no placeholder, task timestamps are
unchanged and the comment body is absent from application logs and activity history.

Test [task identifiers](03-architecture.md#task-identifiers) for generated UUIDv7 IDs and correct
display references. Verify PostgreSQL rejects missing project IDs, null or nonpositive task numbers
and duplicate numbers within one project. Allow the same number in different projects.

Force the project insert and [counter](03-architecture.md#project-counters) insert to fail
separately. Verify each failure rolls back the entire creation transaction and leaves the key
available for retry. Verify a new counter starts at zero and rejects negative values. Fail task
creation after incrementing and confirm rollback. Check that archiving and restoring preserve the
counter and permanent project deletion removes it while retaining the key.

For concurrent claims, verify exactly one committed reservation and matching project. Race permanent
deletion against reuse and confirm the reservation survives.

Verify [key reservations](03-architecture.md#project-key-reservations) across all statuses,
archiving, restoration and permanent deletion. Suggestions skip reserved keys and manual reuse
returns HTTP `409`. After deletion, verify the name is reusable with a fresh key, old task
references cannot resolve to the new project and another workspace can still use the original key.

Submit two differently named projects with the same key in one workspace. Verify only one succeeds.
The other must receive HTTP `409`, retain all form data and show a conflict message. Verify the
suggested alternative requires confirmation.

Test [project keys](03-architecture.md#project-keys) at lengths 1, 2, 10 and 11. Verify input
converts `web2` to `WEB2`. Test backend and database rejection of invalid stored values including
lowercase, non-ASCII letters or digits, leading digits, separators and whitespace. Verify uniqueness
within a workspace, reuse across workspaces and stable task references after a project rename.

Verify [project timestamps](03-architecture.md#project-timestamps) start with both standard
timestamps set and a null archive time. Check that project field changes, archiving and restoring
update `updated_at` and preserve `created_at`. Confirm archiving sets `archived_at` and restoring
clears it. Verify unchanged saves and task creation or edits leave all project timestamps unchanged.

Test the [project timestamp checks](03-architecture.md#project-timestamps) directly in PostgreSQL on
insert and update. For each status, exercise all four combinations of null and populated timestamps.
Only the matching combination may succeed.

Test that `completed_at` and `canceled_at` start null. Cover transitions in both directions between
Completed and Canceled, reopening to Active or On hold and completing or canceling again. Verify
only the current status carries its latest transition time. Preserve both values on same-status
saves, description edits, archiving and restoration.

Verify [project status](03-architecture.md#project-status) defaults to Active, accepts all four
values and rejects null and unknown values. Confirm inferred TypeScript types preserve the four
literals. Verify status changes leave tasks unchanged and archiving and restoring preserve each
status.

Test [project icon and color](03-architecture.md#project-icons-and-colors) defaults when omitted,
valid changes and rejection of nulls, unknown names and raw color codes. Verify the saved choices
render in light and dark themes.

Run the same validation tests for [project descriptions](03-architecture.md#project-descriptions)
and [repository descriptions](06-product-requirements.md#repository-references) on creation and
edit. Verify omission on creation, clearing and whitespace-only input yield SQL `NULL`. Check
trimming, internal line breaks, Unicode, emoji and literal rendering of markup. Test 1,999, 2,000
and 2,001 visible characters and 32,767, 32,768 and 32,769 UTF-8 bytes independently, keeping the
other measure within its limit.

Test [project name uniqueness](06-product-requirements.md#workspaces-and-projects) on creation and
rename. Reject duplicates even with different keys, case or surrounding whitespace. Treat
precomposed `é` and `e` followed by U+0301 as equivalent. Allow names differing by accents,
punctuation or internal spacing. Allow a project to change its own capitalization and preserve the
trimmed spelling. Verify cross-workspace reuse, reservation while archived, restoration and reuse
after permanent deletion.

Test the [project workspace constraint](03-architecture.md#project-workspace). Allow multiple
projects in one workspace. Reject null and nonexistent workspace IDs. Verify that deleting a
workspace fails without data loss when even one project remains, including when the only project is
archived.

Test [workspace ownership](03-architecture.md#workspace-ownership) with a valid owner, a missing
owner and a nonexistent user. Verify that deleting an owner fails while any workspace still
references them.

Exercise workspace isolation, revoked sessions, MCP scopes, OTP abuse safeguards, simultaneous task
creation, rich-text edit conflicts, status timestamps, archive and restore, relationship cycles and
milestone calculations. Include keyboard navigation and the main personal workflow in browser tests.

| Test scenario                                                           | Expected result                                                                                                                                                                                                          |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Milestone search](06-product-requirements.md#milestone-search)         | Run the idea title search cases against milestones. Check Overdue only and Archived separately, preserving the selected sort. Exclude matches found only in assigned task titles.                                        |
| [Idea search](06-product-requirements.md#idea-search)                   | Match mixed-case title fragments and literal `%`, `_` and backslashes. Exclude description-only matches and other projects, even when accessible. Verify status and archive filters and non-default sorting together.    |
| [Task search](06-product-requirements.md#task-search)                   | Match mixed-case title fragments and full identifiers. Treat wildcards literally. Exclude partial identifier matches and results from other projects.                                                                    |
| Multiple simultaneous task creations                                    | Unique numbers within each project from its [counter](03-architecture.md#project-counters). Verify independent sequences starting at 1, no reuse after deletion and unchanged project timestamps.                        |
| [Kanban status change](07-ui-ux.md#kanban) by drag or keyboard          | Same status and sorted position, with a screen reader announcement                                                                                                                                                       |
| Failed Kanban update                                                    | Previous status and position restored and error communicated                                                                                                                                                             |
| Concurrent updates to different fields                                  | Both changes preserved                                                                                                                                                                                                   |
| Concurrent edits to a document or a task, idea or milestone description | Reject stale versions, return HTTP 409 through REST and preserve the local draft. Test MCP conflicts for permitted task writes. Verify denial of idea, milestone and document writes.                                    |
| Concurrent priority and description edits                               | Both changes persist regardless of save order. Only the description edit advances its version.                                                                                                                           |
| Duplicate label association                                             | No duplicate record                                                                                                                                                                                                      |
| Repeated status assignment                                              | No update, timestamp change or additional activity entry                                                                                                                                                                 |
| Double-click or lost task creation response                             | Block repeated clicks while pending. Do not automatically resend. Allow intentional creation of separate tasks with identical titles.                                                                                    |
| Concurrent blocking relationships                                       | Start with A blocking B. Race B blocking C against C blocking A. Only one may commit.                                                                                                                                    |
| Failed activity insertion                                               | Entire mutation rolled back                                                                                                                                                                                              |
| [Transaction retries](03-architecture.md#transaction-retries)           | Exercise deadlocks and serialization failures with real PostgreSQL. Verify full rollback, bounded attempts, delays with jitter and no duplicate writes or external effects. Check excluded failures and safe retry logs. |
| Concurrent reordering when implemented                                  | Consistent final ordering                                                                                                                                                                                                |
| Repeated archive operation                                              | No unintended side effects                                                                                                                                                                                               |

## M3 recovery test

Using disposable test data, create a
[manual encrypted backup](10-development-workflow.md#hosting-and-recovery-direction). Restore it
into a separate, isolated database. Compare the restored user accounts, projects and tasks with the
originals, including project ownership and task assignments to projects. If recovery fails or data
differs, fix the issue and repeat the test before storing real project data.

Verify the [credential checks](10-development-workflow.md#hosting-and-recovery-direction) before
reopening a restored instance. Include credentials revoked or consumed since the snapshot. Extend
the test as new authentication methods and grants are introduced.
