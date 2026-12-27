# Implementation plan

Follow the [current topic](../README.md#current-topic). Complete one sub-milestone at a time. Define
scope, dependencies, tests and acceptance criteria, verify the outcome and update documentation
before proceeding. Include security and quality throughout. Introduce
[supporting dependencies](02-technology-stack.md#supporting-dependencies) when needed for the
assigned milestone.

## Configuration review

Before implementation and again before production deployment, check the following against official
documentation, applicable free skills and available measurements. Keep provisional values open to
revision and obtain approval before materially changing them.

- Check [environment variables and validation](04-configuration.md#environment-validation),
  defaults, TypeScript and Biome compatibility.
- Review Fastify timeouts, PostgreSQL connection and query limits, CI performance and timeouts,
  ARM64 compatibility and actual Raspberry Pi capacity. Keep checks that require a running system at
  their assigned milestones.
- Verify dependency versions, advisories, licenses and costs. Do not enable paid services or
  automatic billing without approval.

## Architecture checks before each milestone

Before implementing each relevant milestone, Codex must check the affected tables, columns,
constraints, indexes, foreign key deletion rules, transactions and rollback against the
requirements, security rules and test plan. Verify workspace and project isolation, concurrent
writes and duplicate prevention. Check migrations, inferred database types and generated API types
with the selected tools. Measure relevant queries with representative data. If a check requires the
milestone implementation, define the acceptance test before coding and verify it before closing that
milestone. Flag conflicts before changing agreed decisions.

## UI checks before each milestone

For new pages and significant UI changes, follow the
[Astryx workflow](11-ai-agents.md#astryx-workflow). Review available components, responsive layouts,
light and dark themes, keyboard and screen-reader interaction, and
[shared interface states](07-ui-ux.md#shared-interface-states), including permission denial. Check
official documentation and relevant free skills. Include the applicable cases in acceptance tests.

Complete a [UX review](09-testing.md#ux-reviews) before closing each milestone that changes a
user-facing workflow.

## Foundation checks

Use the existing Git repository and its GitHub remote. Creating another remote requires separate
approval. Follow the [milestone skill workflow](11-ai-agents.md#milestone-skill-workflow).

Maintain the web → API → PostgreSQL path, generated contracts and
[foundation tests](09-testing.md#foundation-acceptance-checks). Verify clean installs, production
builds and [compatibility on Windows and ARM64](10-development-workflow.md#compatibility-workflow)
with `Both`. Review [job timeouts](10-development-workflow.md#ci-job-timeouts) against measured
runtimes on both platforms. Verify
[main branch protection](10-development-workflow.md#version-control) and
[action advisory monitoring](10-development-workflow.md#ci-security).

### Fastify timeout evaluation

Verify [Fastify timeouts](04-configuration.md#fastify-timeouts) against idle sockets and slow but
valid requests. Check the response, cancellation of active queries and other downstream work, and
the independent [PostgreSQL limits](04-configuration.md#postgresql-query-and-transaction-timeouts).

- Repeat [database cancellation and recovery tests](09-testing.md#database-cancellation-tests)
  against the cumulative handler deadline as each workflow ships. Reassess the query timeout under
  [DEF-032](deferred-decisions.md#deferred-decisions).
- At M5, check long-lived MCP connections and streaming requirements.
- During performance testing, check realistic concurrency and slow clients.
- Before production deployment, check Raspberry Pi resources and align reverse proxy timeouts with
  the API deadlines.

### Declaration checks

Follow the [per-app declaration settings](04-configuration.md#shared-strictness-settings). Check
each dependency group as it enters the project. Include Biome and VS Code in the tooling
compatibility review. Investigate alternatives before proposing a TypeScript downgrade or weaker
checks.

Review type checking performance and compatibility across both applications, including
authentication, database type inference, generated contracts and Playwright.

Repeat full declaration checks with `--skipLibCheck false` for affected applications on dependency
upgrades and for both applications independently on TypeScript upgrades.

If blocked, investigate immediately. Check duplicate declarations, dependency versions and upstream
fixes. Measure local and CI costs before proposing a change. Obtain approval before relaxing checks.

## Product milestones

Apply the [M3 first-use criteria](01-product-vision.md#m3-first-usable-version) and
[M9 completion criteria](01-product-vision.md#m9-complete-mvp) when assessing those milestones.

| ID  | Outcome                           | Acceptance focus                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1  | Authentication and workspace      | Email OTP, [recovery codes](08-security.md#regular-user-recovery), protected routes, sessions, sign-out and isolated automatic personal workspace. Include [security events](08-security.md#security-events), [scheduled cleanup](08-security.md#scheduled-cleanup) and [personal activity](07-ui-ux.md#personal-security-activity). Verify expired session and verification record cleanup and measure email delivery time.               |
| M2  | Projects                          | Shell, sidebar, creation, settings and project lifecycle                                                                                                                                                                                                                                                                                                                                                                                   |
| M3  | Core tasks and first personal use | Create and manage tasks with readable identifiers, rich text, list, search and filters. Meet the [migration and recovery requirements](01-product-vision.md#m3-first-usable-version) before using Taskimum for its own development.                                                                                                                                                                                                        |
| M4  | Task organization                 | Subtasks, labels, links, dates, relationships, comments, activity and repository references                                                                                                                                                                                                                                                                                                                                                |
| M5  | MCP integration                   | Before integration, check [SDK advisories](https://github.com/modelcontextprotocol/typescript-sdk/security/advisories), applicable patches, authentication compatibility and [permission boundaries](11-ai-agents.md#runtime-mcp-integration). Connect an external agent, scope access, exercise authorized actions and verify revocation. Review [idempotency keys](deferred-decisions.md#open-planning-questions) for repeated requests. |
| M6  | Ideas, milestones and documents   | Link planning records, calculate progress and round-trip Markdown                                                                                                                                                                                                                                                                                                                                                                          |
| M7  | Views and usability               | Overview, [Kanban](07-ui-ux.md#kanban), sorting, search and view preferences                                                                                                                                                                                                                                                                                                                                                               |
| M8  | Authentication enhancements       | Passkeys, GitHub sign-in with [token safeguards](08-security.md#oauth-token-storage), secure linking, invitation-only registration and account controls                                                                                                                                                                                                                                                                                    |
| M9  | MVP completion                    | Address real-use issues, review security and documentation and verify end-to-end workflows                                                                                                                                                                                                                                                                                                                                                 |

### Product sub-milestones

Work through each row in order. Apply the acceptance focus above and the
[detailed tests](09-testing.md#product-coverage) as each capability becomes available.

Retain the [Drizzle mutation safeguards](05-coding-conventions.md#drizzle-mutation-safeguards) and
[lint regression fixtures](09-testing.md#drizzle-mutation-tests). Protect the
[nine-table schema](03-architecture.md#authentication-tables) with
[permission and startup checks](04-configuration.md#permission-provisioning), migration regression
tests and [interruption safeguards](03-architecture.md#interrupted-authentication).

Preserve [OTP issuance and consumption](03-architecture.md#otp-coordination), shared accounting,
trusted IP handling and SMTP capacity limits. Record
[security events](03-architecture.md#security-events) with each dependent operation.

| Stage | Sequence                                                                                                                                                                                           | Completion check                                                                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1    | M1.5 Administration, security activity, scheduled cleanup and operational verification                                                                                                             | Verify sign-in, recovery, sign-out, workspace isolation, owner controls, cleanup and [appearance](07-ui-ux.md#appearance-preferences) on reload.  |
| M2    | M2.1 Application shell • M2.2 Project creation • M2.3 Settings • M2.4 Archive and deletion                                                                                                         | Exercise the entire project lifecycle and reject unauthorized access across accounts.                                                             |
| M3    | M3.1 Database and identifiers • M3.2 Creation and editing • M3.3 Rich text • M3.4 Lists and search • M3.5 Lifecycle and verification                                                               | Meet the [first-use criteria](01-product-vision.md#m3-first-usable-version) and begin tracking Taskimum development in Taskimum.                  |
| M4    | M4.1 Dates and labels • M4.2 Subtasks and relationships • M4.3 Links and repositories • M4.4 Comments • M4.5 Activity                                                                              | Verify the organization features together, including transaction rollback and conflicting edits.                                                  |
| M5    | M5.1 Authentication • M5.2 Permissions, project access, revocation and [Connected agents](07-ui-ux.md#connected-agents) • M5.3 Read tools • M5.4 Write tools • M5.5 Comprehensive security testing | Test security at each step. Verify that an external agent can act only within explicit project grants and loses access immediately on revocation. |
| M6    | M6.1 Ideas • M6.2 Milestones • M6.3 Documents • M6.4 Markdown • M6.5 Integration                                                                                                                   | Verify lifecycle operations, cross-record associations, progress and Markdown round trips.                                                        |
| M7    | M7.1 Overview • M7.2 Kanban • M7.3 Preferences • M7.4 Responsive design and accessibility                                                                                                          | Perform core workflows on desktop, tablet and mobile and with keyboard navigation.                                                                |
| M8    | M8.1 Passkeys • M8.2 GitHub sign-in and [provider accounts](03-architecture.md#accounts) • M8.3 Account linking • M8.4 Invitation-only registration • M8.5 Account controls                        | Verify each sign-in method, recovery, linking and account protections.                                                                            |
| M9    | M9.1 Real-world feedback • M9.2 Security review • M9.3 Performance • M9.4 Recovery and documentation • M9.5 Release readiness                                                                      | Meet all [MVP criteria](01-product-vision.md#m9-complete-mvp), including at least four weeks of real project use.                                 |

### M1.5 implementation checkpoints

Follow the [current scope](../README.md#current-topic). Use the existing dependencies and
infrastructure. Complete these checkpoints in order, applying the
[relevant skills](11-ai-agents.md#milestone-skill-workflow) and focused tests at each step. Use
[separate disposable PostgreSQL 19 instances and isolated Mailpit](09-testing.md#local-test-runs)
for API and browser verification. Leave existing databases untouched.

1. **Readiness and security.** Review dependencies, configuration, architecture and
   [security threats](08-security.md#security-verification). Check the outstanding deferrals.
   Confirm the reported regression baseline of 183 tests (32 unit, 82 API and 69 browser) against
   the current checkout. Record counts by suite and browser project and explain any discrepancies.
2. **Registration deadline.** Update the [registration pair](03-architecture.md#otp-coordination),
   permissions, [migration](10-development-workflow.md#registration-deadline-migration) and all
   writers together. Verify deadline enforcement, rollback and concurrent registration.
3. **Scheduled cleanup.** Implement the
   [schedule and deletion rules](08-security.md#scheduled-cleanup). Verify that runs cannot overlap,
   [timeouts](04-configuration.md#cleanup-timeouts) apply, shutdown waits for cleanup and valid
   registrations survive.
4. **Administration backend.** Implement the
   [three owner-only operations](03-architecture.md#administration-contracts). Verify authorization,
   build information, registration changes and atomic security events.
5. **Personal activity backend.** Implement the
   [activity endpoint](03-architecture.md#personal-security-activity). Check isolation, retention,
   device attribution and query performance.
6. **Generated contracts.** Regenerate [OpenAPI](../../apps/api/openapi.json) and the web TypeScript
   types. Verify strict response schemas and all 32 operations, preserving the original 28 and
   adding the four operations from checkpoints 4 and 5.
7. **Web interface.** Implement [administration](07-ui-ux.md#settings-and-administration) and
   [personal activity](07-ui-ux.md#personal-security-activity) with Astryx. Verify accessibility,
   conflict handling, explicit saving after reauthentication and usable session controls when
   activity fails to load.
8. **Final verification.** Complete [operational verification](#m15-operational-verification) and
   the [completion checks](#sub-milestone-completion). Reconcile final counts with checkpoint 1,
   accounting for added, replaced, skipped and excluded tests by suite and browser project. Explain
   any coverage gaps. Complete security and quality reviews and update the documentation and
   [changelog](../../CHANGELOG.md).

Keep changes local, unstaged and uncommitted during review. Require independent review and
[explicit approval](../../AGENTS.md#scope-and-approval) before opening a PR.

### M1.5 operational verification

Use the [isolated test setup](09-testing.md#local-test-runs) and
[product coverage](09-testing.md#product-coverage). Report results and gaps for all eight areas in
the final M1.5 report.

- **Authentication** — Verify registration, sign-in, recovery, sessions and sign-out. Report
  [recovery code repair](08-security.md#recovery-code-repair) separately for concurrent changes,
  interrupted requests and database failures.
- **Administration** — Verify [owner access](08-security.md#application-administration),
  registration changes and build information.
- **Security activity** — Check [personal activity](07-ui-ux.md#personal-security-activity)
  isolation, retention boundaries and device attribution.
- **Cleanup** — Test [scheduling and concurrency](08-security.md#scheduled-cleanup), rollback,
  [timeouts](04-configuration.md#cleanup-timeouts), backlog recovery and shutdown. Report each
  [registration handoff](03-architecture.md#public-registration) result explicitly. A paused signup
  must survive cleanup and finish within its deadline. Cleanup must remove an abandoned identifier
  after expiry. Expiry while waiting for either the accounting row or the settings row must block
  account creation. Test each lock separately.
- **Database** — Check schema constraints,
  [migration](10-development-workflow.md#registration-deadline-migration),
  [permissions](04-configuration.md#permission-provisioning) and query performance.
- **Email** — Include the three [email timing measurements](09-testing.md#product-coverage), sample
  counts and supported percentiles.
- **Workspace** — Verify isolation and [appearance preferences](07-ui-ux.md#appearance-preferences)
  after reload.
- **Frontend** — Run all four [browser projects](09-testing.md#playwright-projects). Check
  responsive layouts, accessibility and [Astryx](11-ai-agents.md#astryx-workflow).

Keep all seven [historical deferrals](deferred-decisions.md#open-planning-questions) open and state
that their full list remains unconfirmed. Report database provisioning, production proxy
restrictions, physical-device checks and manual screen-reader checks as separate items outside the
automated results.

### Before planning the application shell

Finish all of the following before starting M2.1 planning. Keep each frontend topic separate for
review.

1. Fix
   [session verification on initial load and tab return](03-architecture.md#cross-tab-authentication).
   Establish [browser regressions](09-testing.md#product-coverage) first. Preserve session rotation,
   request serialization, drafts and focus restoration.
2. Reassess browser session organization and administration folder structure separately after the
   verification fix.
3. Complete manual screen-reader and physical-device checks. Identify and resolve the
   [outstanding M1 verification work](deferred-decisions.md#open-planning-questions), including all
   seven historical deferrals. Keep unverified items open.
4. Resolve both [pre-M2 decisions](deferred-decisions.md#open-planning-questions). Finalize
   [project name comparison and uniqueness](03-architecture.md#project-name-uniqueness) and define
   which operations advance project versions, including deletion.

### Authentication workflows

Keep each workflow's requests and transitions local in `apps/web/src/features/auth/`. Preserve
[recovery completion](07-ui-ux.md#recovery-completion), session safeguards and Astryx controls.

- `Entry` opens `Recovery` in `recovery.tsx` with `onReturn`. Its steps are `details`,
  `verifyNewEmail`, `unknown` and `complete`. It handles saved codes, reconciliation and `Codes`.
- `Security` opens `EmailChange` in `email-change.tsx` with a required `session` and `onReturn`.
  Derive the current email from the session and preserve the normalized pair submitted for each
  sequence. Its steps are `details`, `verifyCurrentEmail`, `restart` and `verifyNewEmail`. Use
  `Fresh` for reauthentication and `useCompletion` for final outcomes.
- Pass only `value`, `onChange`, optional `label`, `error` and `isDisabled` to `Otp`. Pass
  `seconds`, `isDisabled` and `onClick` to `Resend`. It owns the countdown, cooldown disabling and
  availability announcement.

### Authentication form hooks

Establish [regression coverage](09-testing.md#authentication-form-regressions) before extracting the
hooks alongside the [authentication workflows](#authentication-workflows).

- In `use-otp-field.ts`, give `Entry`, `Recovery`, `EmailChange` and `Fresh` independent
  `useOtpField` instances. Expose `value`, `error`, `onChange` (clear the error on edit), `validate`
  (six ASCII digits), `reset` (clear both) and `setError`. Callers decide when to clear credentials
  and how to report server errors. Keep recovery failures generic.
- Compose `useRateLimits(address)` from `use-rate-limits.ts` inside `useFormState` only. Keep
  [OTP deadlines](07-ui-ux.md#otp-resend) per form, address and operation. Use `performance.now()`,
  round remaining seconds up, refresh send countdowns every 500 ms and schedule the earliest expiry.
  Clean up both timers. Default to 60 seconds for ordinary sends and 30 seconds for HTTP 429 without
  a usable wait. Keep `limit`, `wait`, `cancelWait`, `seconds`, `sendLimited` and `submitLimited`
  separate from request coordination, duplicate protection and translated feedback.
- Check the required provider inside `useCompletion`. Keep `useRecoveryReview` optional and preserve
  provider placement. Retain the onboarding effect in `Profile` so the recovery step persists after
  `SetupCodes` consumes the review target.

### Sub-milestone completion

Keep [unresolved verification deferrals](deferred-decisions.md#open-planning-questions) in force.
Use the [isolated test setup](09-testing.md#local-test-runs) for API and browser suites. Keep
production IP-dependent authentication restricted until the
[reverse proxy and trust boundaries](08-security.md#client-ip-handling) are verified.

Apply the [security verification workflow](08-security.md#security-verification) throughout each
milestone and before production.

For every sub-milestone, review the applicable skills and official documentation. Verify
architecture, configuration and security requirements. Pass relevant automated tests, type checking
and linting. Check affected UI and accessibility throughout development. Report manual screen-reader
and physical-device coverage separately from automated checks. Update documentation, resolve
blocking defects and report remaining risks and deferred work.

Deliver each workflow incrementally. Extend and retest earlier workflows as dependencies arrive. For
example, verify task deletion at M3, then retest with comments at M4 and milestone and idea
associations at M6. M7 and M9 consolidate earlier accessibility and security checks. After M9,
complete the [stable release review](01-product-vision.md#release-stages) before releasing `1.0.0`.
