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
[automated screenshot settings](#playwright-diagnostics-and-reports) unchanged.

Check navigation, labels, validation, error recovery and unnecessary steps. Perform the
[accessibility checks](#accessibility) alongside visual review. Explain findings in plain English,
identify the affected step and describe the impact. State what could not be verified. Obtain
approval before material design changes.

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
Use **Run global teardown** in the Playwright sidebar to free the ports before running `pnpm test`
or `pnpm test:e2e`.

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
browser. Check cookie isolation and trusted origins with real sign-in and sign-out at M1.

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

| [Diagnostic](https://playwright.dev/docs/test-use-options) | Local               | CI                                   |
| ---------------------------------------------------------- | ------------------- | ------------------------------------ |
| `use.screenshot`                                           | `"only-on-failure"` | `"only-on-failure"`                  |
| `use.trace`                                                | `"off"`             | `"on-first-retry"` for browser tests |
| `use.video`                                                | `"off"`             | `"off"`                              |
| Reporters                                                  | `list`              | `github` and `html`                  |

Playwright
[cleans its output directory](https://playwright.dev/docs/api/class-testconfig#test-config-output-dir)
on each invocation. Keep both stages of `pnpm test` separate under the ignored roots.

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
  data survives the round trip.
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

At M0.4, capture [Fastify logs](10-development-workflow.md#logging) with logging enabled for these
checks.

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

At M0.5, verify the [database roles](04-configuration.md#postgresql-roles) and
[test credentials](04-configuration.md#test-database-configuration) on disposable PostgreSQL
instances only.

- Application roles can read and modify authorized data.
- Application roles cannot create, alter or drop application tables.
- Migration roles can make schema changes.
- No application or migration role has superuser privileges.
- Both test roles are denied access to a separate disposable database representing development.
- Missing or incorrect test credentials stop execution before any data changes.
- Running applications have no access to migration credentials.

## Drizzle mutation tests

For both `db` and `tx`, include positive and negative API lint fixtures for
[Drizzle mutations](05-coding-conventions.md#drizzle-mutation-safeguards). Verify that updates and
deletes with explicit filters pass and that omitting `.where()` fails with the corresponding rule.
At the service boundary, test that missing and undefined filters cannot change data. Use the
isolated test database to verify that other users' and workspaces' rows remain unchanged.

## Product coverage

- Check [navigation defaults](07-ui-ux.md#navigation-and-discovery), project search by key and name,
  grid and list switching, and task view precedence across URLs, users and projects. Verify
  generated workspace slugs are unique, contain no personal names or email addresses and remain
  stable on rename.
- Cover [shared interface states](07-ui-ux.md#shared-interface-states) and
  [milestone UI checks](12-implementation-plan.md#ui-checks-before-each-milestone), including
  clearing empty searches, archive visibility, focus, reduced motion and System theme overrides.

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
  status and that changing either an idea or a linked task leaves the other status unchanged. At
  M0.5, verify that inferred TypeScript types preserve exactly the four `idea_status` literals.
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
  time. Neither completion nor cancellation changes task statuses. At M0.5, verify inferred
  TypeScript types preserve exactly the three `milestone_status` literals.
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
- Test each [OTP rate limit](08-security.md#otp-rate-limits) at and beyond its threshold, including
  direct requests, concurrent resends, normalized address variants, shared IPs and attempts across
  replacement codes. Verify the countdown, HTTP 429 with `Retry-After`, no email on blocked sends
  and restored access after limits expire.
- Test [verification fields](03-architecture.md#verifications) with missing, empty and
  whitespace-only data, invalid expiration times and supported stored formats. Verify immutable
  creation times, update timestamps, request size limits and rejection of unauthorized reads and
  writes. Test concurrent use of one code and check logs for identifiers, values and codes.
- Verify both [verification indexes](03-architecture.md#verifications) and their column order.
  Insert matching identifiers with distinct creation times and confirm lookup returns the newest
  row.
- At M1, verify [identifier hashing](08-security.md#verification-identifiers) across enabled
  verification flows. Check that stored identifiers omit the original email or token, different
  purposes for one address remain distinct, and lookup, resend, consumption and cleanup work.
  Exercise a missed hash lookup and check application and database logs for exposed fallback
  identifiers. Repeat when adding providers.
- At M1, verify [email OTP storage and rotation](08-security.md#email-verification-codes) with test
  codes. Check that stored values are encrypted, resending invalidates the previous code even when
  emails arrive out of order, and the latest code works only once. Include concurrent resend
  attempts. Test six digits including a leading zero, expiry just before and at five minutes,
  success after two incorrect attempts and rejection after three failures even with the correct
  code.

- Review every field against its
  [validation rules](03-architecture.md#validation-and-error-handling). Cover valid and invalid
  values, boundaries, omitted, null and empty input where applicable, and attempts to set
  server-controlled fields. Include direct API requests and database constraint checks.

- Test [regular user recovery](08-security.md#regular-user-recovery). Verify one-time display of 10
  codes, copying, downloading, hash-only storage and no administrator retrieval. Reject codes from a
  replaced set, reuse (including concurrent attempts) and unverified replacement addresses. Check
  isolation from owner recovery.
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
- Check [email normalization](08-security.md#email-normalization) across all account flows. Confirm
  case and surrounding whitespace variants identify one account, dots and plus tags remain distinct,
  and PostgreSQL rejects uppercase or duplicate inserts. Compare application and database
  lowercasing for accepted addresses under the deployment locale. Test otherwise valid addresses at
  254 and 255 bytes and local parts at 64 and 65 bytes after normalization. Verify frontend and
  backend agree and PostgreSQL rejects direct inserts over 254 bytes.
- Test [display name onboarding](07-ui-ux.md#display-name) for regular users and the owner. Check
  the temporary name, profile edits, Hebrew, duplicates and lengths 0, 1, 100 and 101 after
  trimming. Confirm choosing `User` completes onboarding without prompting again. Verify
  [the completion timestamp](03-architecture.md#users) starts null, rejects client writes and is set
  by PostgreSQL only once, even with concurrent submissions. Profile edits must preserve it.
- Test [generated avatars](07-ui-ux.md#avatars) with Hebrew and other Unicode names. Check that
  renaming updates initials while preserving color. Verify no external avatar requests occur and
  direct attempts to set an avatar URL fail without changing the null value.
- Check [user timestamps](03-architecture.md#users) before and after successful and failed sign-ins,
  profile edits, email changes, ordinary requests and session refreshes. Verify `last_login_at`
  starts null and clients cannot set it.
- Test [session lifetime](08-security.md#session-lifetime-and-renewal) before and at each deadline.
  Verify no early or background timer renewal, renewal on eligible use after 24 hours and rejection
  after seven days without renewal. Renew near day 30 and verify that `sessions.created_at` stays
  unchanged. Check the stored expiry and cookie lifetime against the remaining time. Test repeated
  requests near the deadline for unnecessary renewal writes. Check that both Fastify and Better Auth
  reject the session at the absolute limit even before cleanup. Verify cleanup removes it even if
  `expires_at` is later.
- Test [session navigation and privacy](08-security.md#session-navigation-and-privacy) after expiry
  and sign-out. Accept a valid internal destination. Reject external, scheme-relative and disguised
  external destinations and fall back to All projects. Compare missing and unauthorized private
  resources across accounts. Check [response headers](04-configuration.md#caching) through the
  proxy. On a shared browser, test Back, open tabs and switching accounts for stale private data.
- Test permanent project deletion immediately before and at the freshness deadline, including direct
  API requests with the correct typed project name. Require fresh authentication, authorization and
  confirmation together. Verify individual resource deletion retains its safeguards without a
  project-level OTP.
- Test [recent authentication](08-security.md#recent-authentication) immediately before and at the
  15-minute boundary, including direct requests. Verify ordinary activity and renewal cannot extend
  freshness, OTP reauthentication restores access and normal work remains available. Check every
  protected action and preserve separate authorization and email verification rules.
- Test [session revocation](08-security.md#session-cookies) with two signed-in browser contexts.
  Revoke the second session from the first. With its original cookie still present, the second
  context must lose access on its next protected request. Confirm the first session still works.
- Test [session token safeguards](08-security.md#session-token-storage) over HTTPS. Inspect
  [session cookies](08-security.md#session-cookies) on sign-in and renewal in local HTTP development
  and HTTPS production. Verify the exact cookie name in each environment, including lookup and
  removal on sign-out. Verify the environment-specific Secure flag, HttpOnly, SameSite=Lax, Path=/
  and no Domain attribute. Verify the browser withholds them from sibling and child subdomains.
  Check logs and non-authentication responses for token or cookie leaks. Verify sign-out invalidates
  the current session and recovery invalidates every session.
- At M1, verify [both IP columns](03-architecture.md#ip-address-columns) round-trip IPv4 and IPv6
  through the selected adapter. Test Better Auth empty-string normalization, missing values and
  rejection of client writes. Verify direct database writes reject malformed addresses and ranges
  such as IPv4 /24 and IPv6 /64.
- At M1, test [client IP handling](08-security.md#client-ip-handling) with verified IPv4 and IPv6
  addresses. Verify the full sign-in IP survives renewal, unavailable addresses remain null, rate
  limits work and spoofed headers cannot change stored addresses or bypass limits.
- Verify database-generated event IDs and timestamps, server-generated request IDs when available
  and nulls for unavailable optional fields. Test backend validation and database constraints. Cover
  all [security event types and outcomes](08-security.md#security-event-types-and-outcomes). Reject
  unknown values, distinguish incorrect sign-in codes from rate limits and verify translated
  descriptions.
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
  with the verified ID. For incorrect codes and rate-limited sign-ins, verify a null user ID and
  exclusion from personal activity even for a registered email. Reject client-supplied attribution
  and names or emails in metadata. Test
  [`SECURITY_EVENT_RETENTION_DAYS`](04-configuration.md#api-variables-from-planning) with omission
  (30 days) and both endpoints (1 and 365). Verify startup rejects blank, nonnumeric, fractional,
  zero, negative and above-limit values. Exercise daily cleanup before and after the default and
  configured cutoffs measured from event time.
- Test [user-agent privacy](08-security.md#user-agent-privacy) across session creation, renewal,
  security events and logging. Verify no raw user-agent headers persist. Test overlapping
  identifiers (Edge, Chrome and Safari, Android and Linux), partial matches and allowlisted output
  only. Missing, malformed or unrecognized headers must not block sign-in or change permissions.
  Check the fallback label in both lists and test
  [both family columns](03-architecture.md#device-labels) in both tables for nulls, trimming, empty
  values, lengths 1, 64 and 65 and rejected client writes. Verify `sessions.user_agent` remains
  null.
- Test [scheduled cleanup](08-security.md#scheduled-cleanup) after successful startup, after
  downtime and at the 24-hour interval. Verify concurrent startup and scheduled runs cannot overlap
  across instances. Expired sessions and codes must already fail even if cleanup is overdue. Verify
  cutoff boundaries, preservation of active records, failure logging without secrets and successful
  retry on the next run.
- Verify [session mappings](03-architecture.md#sessions) with multiple sessions for one user, null
  metadata, duplicate token rejection, required fields, user references, expiration and timestamps.
  Permanently delete a test user and verify all their sessions disappear while sessions belonging to
  other users remain intact.
- Verify the [user field mappings](03-architecture.md#users) through Better Auth and PostgreSQL.
  Check required fields, email uniqueness, verification and avatar defaults, and timestamp behavior
  on profile changes.
- Before M8 GitHub sign-in, test [OAuth token handling](08-security.md#oauth-token-storage) for
  first sign-in, linking and repeat sign-in. Verify requested and granted scopes, persistent
  identity, absence of unnecessary tokens and encryption of each required token at rest. Test null
  and empty values, exact token round trips, documented length boundaries, missing and invalid
  expirations, rejection of expired credentials and client writes, and token exclusion from
  responses, logs and frontend configuration.
- Test [provider identifiers](03-architecture.md#accounts) for missing, empty and whitespace-only
  values, including direct database writes. Reject client overrides and unconfigured providers.
  Verify exact casing, provider-specific format and length boundaries, and stable GitHub identity
  after a username change.
- Test [provider account uniqueness](03-architecture.md#accounts) with concurrent link attempts.
  Reject one provider identity linked to different users and two identities from the same provider
  linked to one user. Allow the same external ID across distinct providers. Permanently delete a
  test user and verify all their local provider links are removed while other users retain theirs.
- At M1, test the [account schema](03-architecture.md#accounts) without `password` before finalizing
  migrations. Cover first owner sign-in with an unverified email, OTP signup and repeat sign-in,
  recovery and provider account reads and writes. Verify password sign-in, creation and reset cannot
  succeed. If the column is required, repeat with the null-only fallback and verify PostgreSQL
  rejects non-null writes.
- At M1, exercise the selected Better Auth adapter against PostgreSQL for all four
  [authentication tables](03-architecture.md#authentication-tables). Verify inserts use the database
  default, stored IDs are UUIDv7 and Better Auth receives the same IDs. Exercise OTP verification,
  sign-in, session lookup and sign-out. Test provider account creation with a fixture if the OTP
  flow creates no account row.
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
- At M0.5, verify inferred TypeScript types for the
  [registration mode enum](03-architecture.md#application-settings) accept only supported values.
  Reconsider the enum if inference produces unrestricted `string`. Test database rejection of null,
  omitted and unknown modes. Verify `invitation-only` is rejected before the M8 migration and
  accepted afterward.
- Test [registration](08-security.md#registration) defaults, explicit initial values and rejection
  of unsupported modes. Verify that owner changes survive restarts and redeployments with the
  variable removed or set to a different supported value.
- Race signup against disabling registration across two API instances using PostgreSQL. Force each
  [commit order](08-security.md#registration) and verify the result in the database.
- Request a signup code while registration is open, disable registration on another API instance and
  verify the pending signup fails immediately without restarting. Confirm existing users can still
  sign in and the security log records the actor and both modes.
- Check that only the application owner can change registration settings, including through direct
  API requests. Verify that ownership alone cannot read another user's private tasks.
- Verify that only the application owner can retrieve
  [About page](07-ui-ux.md#administration-about-page) data through the application. Test direct
  requests from other users, workspace owners, anonymous visitors and agents. Check that mismatched
  frontend and backend commits display separately.

Verify the default workspace name and allow duplicate workspace names across accounts. Test
[workspace and project names](06-product-requirements.md#workspaces-and-projects) at creation and
rename for trimming, lengths 1 and 100, Unicode and emoji. Verify the frontend and backend each
count a letter with a combining accent, a flag emoji and a joined family emoji as one character,
including at the length limit. Reject empty or whitespace-only names, 101 characters, line breaks
and control characters. In both frontend and backend, use names within the character limit to test
the [UTF-8 size limit](03-architecture.md#workspace-and-project-names). Accept 2,047 and 2,048
bytes. Reject 2,049 bytes before grapheme counting. Verify a clear error for each limit and no
truncation.

Verify automatic workspace creation saves the
[browser time zone](03-architecture.md#workspace-time-zone) when it differs from the server time
zone and uses `UTC` for missing or unsupported values. Confirm a later browser time zone change
leaves the workspace unchanged. Test owner updates with `Asia/Jerusalem` and `UTC`. Verify unknown
names and `+02:00` produce a validation message without changing the saved value. Reject changes by
other users.

Verify PostgreSQL generates the
[workspace ID and timestamps](03-architecture.md#workspace-ids-and-timestamps) on insert. Check for
UUIDv7. A rename must preserve `id` and `created_at` and update `updated_at`. Saving the same name,
restarting the backend and creating or editing tasks must leave both workspace timestamps unchanged.

Verify registration creates one personal workspace per account. Test retries and concurrent creation
attempts for the same owner. Confirm PostgreSQL rejects duplicates and permits different owners.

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
