# Implementation plan

Follow the [current milestone](../README.md#current-topic). Complete one sub-milestone at a time.
Define scope, dependencies, tests and acceptance criteria, verify the outcome and update
documentation before proceeding. Include security and quality throughout. Introduce
[supporting dependencies](02-technology-stack.md#supporting-dependencies-by-milestone) at their
assigned milestones.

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

## M0 — Foundation

At the skills installation stage, complete the
[full planning review](11-ai-agents.md#development-skills), including security. Follow the
[milestone skill workflow](11-ai-agents.md#milestone-skill-workflow) throughout implementation.

| Milestone | Name                                       | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0.1      | Preparation and compatibility              | Complete the [implementation readiness review](11-ai-agents.md#implementation-readiness), resolve blockers and obtain user approval of the report before coding                                                                                                                                                                                                                                                                                                                                                                         |
| M0.2      | Monorepo initialization and common tooling | pnpm workspaces, existing Git state, license, TypeScript, Biome and repository structure                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| M0.3      | Frontend foundation                        | Next.js, React, Astryx, `lucide-react`, plain CSS and next-intl. Verify that [Astryx Icon](07-ui-ux.md#icons) controls the size and color of a Lucide icon.                                                                                                                                                                                                                                                                                                                                                                             |
| M0.4      | Backend foundation                         | Fastify, Zod, logging, configuration and error handling                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| M0.5      | Database foundation                        | PostgreSQL, Drizzle, provisional Postgres.js, migrations and schema type inference including the [registration mode enum](03-architecture.md#application-settings) check and [database permission tests](09-testing.md#database-permission-tests)                                                                                                                                                                                                                                                                                       |
| M0.6      | API contracts and integration              | REST, OpenAPI, Swagger, Hey API and native fetch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| M0.7      | Testing foundation                         | Playwright, Fastify inject, isolated test database and browser smoke tests                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| M0.8      | Development workflow and CI                | Git hooks, GitHub Actions, dependency boundaries, automated checks. Activate and test [Protect main](10-development-workflow.md#version-control). Evaluate automated [action advisory monitoring](10-development-workflow.md#ci-security). Run [compatibility checks](10-development-workflow.md#compatibility-workflow) with `Both`. Verify dependency installation and production builds on Windows and ARM64. Review [job timeouts](10-development-workflow.md#ci-job-timeouts) against measured runtimes, including both platforms. |
| M0.9      | Foundation review                          | Clean installation, production builds, code review, security review and documentation verification                                                                                                                                                                                                                                                                                                                                                                                                                                      |

Use the existing Git repository and its GitHub remote. Creating another remote requires separate
approval.

Foundation ends with a working web → API → PostgreSQL path, generated contracts, tests, CI and
[verification checks](09-testing.md). Authentication, product features, MCP and Pi hosting follow
separately.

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

| Milestone | Type-check scope                                                                 |
| --------- | -------------------------------------------------------------------------------- |
| M0.3      | Next.js, React, Astryx, `lucide-react` and next-intl                             |
| M0.4      | Fastify, Zod and plugins                                                         |
| M0.5      | `drizzle-orm`, `drizzle-kit`, provisional `postgres` and inferred database types |
| M0.6      | Hey API and generated contracts                                                  |
| M0.7      | Playwright                                                                       |
| M0.9      | Mandatory compatibility and type-check performance review for both apps          |
| M1.1      | Authentication and database type compatibility with Drizzle during preparation   |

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
trusted IP handling and SMTP capacity limits. Follow the
[M1.3 checkpoints](#m13-implementation-checkpoints) for authentication. Record
[security events](03-architecture.md#security-events) with each dependent operation.

| Stage | Sequence                                                                                                                                                                                                                                                                                                                                                                                               | Completion check                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1    | M1.1 Database schema, migrations, constraints, permissions and transaction foundations • M1.2 OTP generation, verification, accounting, SMTP and trusted IP handling • M1.3 Authentication, sessions, cookies, renewal, recovery and browser coordination • M1.4 Personal workspace integration and isolation • M1.5 Administration, security activity, scheduled cleanup and operational verification | Verify sign-in, recovery, sign-out, workspace isolation, owner controls, cleanup and [appearance](07-ui-ux.md#appearance-preferences) on reload.  |
| M2    | M2.1 Application shell • M2.2 Project creation • M2.3 Settings • M2.4 Archive and deletion                                                                                                                                                                                                                                                                                                             | Exercise the entire project lifecycle and reject unauthorized access across accounts.                                                             |
| M3    | M3.1 Database and identifiers • M3.2 Creation and editing • M3.3 Rich text • M3.4 Lists and search • M3.5 Lifecycle and verification                                                                                                                                                                                                                                                                   | Meet the [first-use criteria](01-product-vision.md#m3-first-usable-version) and begin tracking Taskimum development in Taskimum.                  |
| M4    | M4.1 Dates and labels • M4.2 Subtasks and relationships • M4.3 Links and repositories • M4.4 Comments • M4.5 Activity                                                                                                                                                                                                                                                                                  | Verify the organization features together, including transaction rollback and conflicting edits.                                                  |
| M5    | M5.1 Authentication • M5.2 Permissions, project access, revocation and [Connected agents](07-ui-ux.md#connected-agents) • M5.3 Read tools • M5.4 Write tools • M5.5 Comprehensive security testing                                                                                                                                                                                                     | Test security at each step. Verify that an external agent can act only within explicit project grants and loses access immediately on revocation. |
| M6    | M6.1 Ideas • M6.2 Milestones • M6.3 Documents • M6.4 Markdown • M6.5 Integration                                                                                                                                                                                                                                                                                                                       | Verify lifecycle operations, cross-record associations, progress and Markdown round trips.                                                        |
| M7    | M7.1 Overview • M7.2 Kanban • M7.3 Preferences • M7.4 Responsive design and accessibility                                                                                                                                                                                                                                                                                                              | Perform core workflows on desktop, tablet and mobile and with keyboard navigation.                                                                |
| M8    | M8.1 Passkeys • M8.2 GitHub sign-in and [provider accounts](03-architecture.md#accounts) • M8.3 Account linking • M8.4 Invitation-only registration • M8.5 Account controls                                                                                                                                                                                                                            | Verify each sign-in method, recovery, linking and account protections.                                                                            |
| M9    | M9.1 Real-world feedback • M9.2 Security review • M9.3 Performance • M9.4 Recovery and documentation • M9.5 Release readiness                                                                                                                                                                                                                                                                          | Meet all [MVP criteria](01-product-vision.md#m9-complete-mvp), including at least four weeks of real project use.                                 |

### M1.3 implementation checkpoints

Local implementation is approved subject to the dependency preflight. Complete and verify each
checkpoint before advancing. Resolve routine details within the approved architecture. Report
material conflicts or new dependency needs before proceeding. Use the
[local security review process](11-ai-agents.md#security-skills). Add no paid services or
infrastructure.

1. Check [dependencies](02-technology-stack.md#authentication-dependencies), configuration,
   [contracts](03-architecture.md#sign-in-contracts),
   [disposable fixtures](10-development-workflow.md#main-ci-jobs) and
   [credential-safe test diagnostics](09-testing.md#playwright-diagnostics-and-reports).
2. Implement [session credentials](08-security.md#session-token-storage), creation, validation and
   authoritative lookup. Verify both expiration deadlines.
3. Enforce [explicit intent](08-security.md#registration), provision the initial owner and complete
   sign-in and registration. Verify
   [atomic personal workspace creation](03-architecture.md#public-registration).
4. Implement [renewal and cookie recovery](03-architecture.md#browser-session-renewal), session
   listing, sign-out and revocation. Verify concurrent and interrupted operations.
5. Implement [OTP reauthentication](08-security.md#otp-reauthentication), atomic replacement and
   protected-action enforcement. Verify freshness after lock waits and explicit reconfirmation.
6. Implement
   [recovery code issuance, regeneration, confirmation and repair](03-architecture.md#recovery-code-contracts).
   Verify account continuity, complete sets, single disclosure and concurrent replacements.
7. Implement
   [email changes and account recovery](03-architecture.md#onboarding-and-identity-change-contracts)
   and the owner CLI. Verify independent proofs, atomic account updates and interrupted delivery.
8. Integrate Next.js, onboarding, accessibility and browser coordination. Run the production web
   build against an isolated Fastify test composition. For this build only, reuse the existing
   generators to produce temporary OpenAPI and TypeScript contracts from that composition in an
   isolated workspace. Keep strict type checking. Avoid handwritten duplicate contracts and
   generator forks. Keep the ordinary API, published OpenAPI and checked-in TypeScript contracts at
   three endpoints.
9. Activate the approved routes in the ordinary application. Regenerate OpenAPI and web types,
   verify all 25 operations, run the [regression suite](09-testing.md#product-coverage) and complete
   [final review](#sub-milestone-completion). Use no permanent runtime flag for the transition.

Preserve and extend the 69-test baseline (18 unit, 35 API and 16 browser tests). Use disposable
PostgreSQL 19 and isolated Mailpit. Leave existing local databases and the separate provisioning
issue untouched. Keep all seven existing verification deferrals open.

### M1.4 Personal workspace integration and isolation

Follow the [current review scope](../README.md#current-topic). Complete and verify each checkpoint
in order. Keep the existing dependencies, database schema and infrastructure.

1. **Readiness.** Review applicable [skills](11-ai-agents.md#milestone-skill-workflow),
   dependencies, architecture and [security risks](08-security.md#security-verification). Trace the
   seven existing verification deferrals through the [open decisions](deferred-decisions.md) and
   merged PRs. Report any uncertainty before closing this checkpoint. Keep every unresolved
   restriction in force, including unidentified deferrals.
2. **Workspace integration.** Establish the
   [workspace module](03-architecture.md#workspace-ownership) and preserve atomic creation. Test
   [slug collision warnings](03-architecture.md#workspace-slugs) on both creation paths and complete
   [bounded reconciliation](03-architecture.md#interrupted-authentication) for interrupted
   [registration](03-architecture.md#public-registration).
3. **Isolation.** Enforce [workspace authorization](08-security.md#workspace-authorization),
   including onboarding, ownership, resource concealment and session checks after lock waits.
4. **API contracts.** Add the three [workspace operations](03-architecture.md#workspace-settings).
   Verify validation and field conflicts. Regenerate OpenAPI and web types for all 28 operations.
5. **Workspace settings.** Link All projects to the [settings form](07-ui-ux.md#workspace-settings).
   Verify renaming, time zone changes, explicit saves, cancellation, disabled controls during saves
   and per-field conflict resolution.
6. **Appearance.** Implement the
   [cookie and serialized saves](04-configuration.md#appearance-cookie). Verify
   [first paint, state preservation and failures](07-ui-ux.md#appearance-preferences).
7. **Final verification.** Complete [regression coverage](09-testing.md#product-coverage),
   [UI checks](#ui-checks-before-each-milestone), [Astryx Doctor](11-ai-agents.md#astryx-workflow)
   and [sub-milestone review](#sub-milestone-completion). Require independent review and explicit
   approval before opening a PR.

Preserve and extend the 135-test baseline (28 unit, 73 API and 34 browser tests). Run all four
browser projects. Follow the [isolated test setup](09-testing.md#local-test-runs) with separate
fresh PostgreSQL 19 instances and isolated Mailpit. Leave existing databases and the separate
provisioning issue untouched. Keep production IP-dependent authentication restricted until the
[reverse proxy and trust boundaries](08-security.md#client-ip-handling) are verified.

Administration screens, personal security activity and scheduled cleanup remain at M1.5. The
application shell, sidebar and project management remain at M2.

### Astryx UI cleanup

Require separate authorization before starting checkpoint 1. Preserve the previous cleanup until its
replacement is verified. Keep Astryx at `0.7.36`. Exclude new dependencies, database changes,
unrelated refactoring and changes to authentication or backend architecture.

Follow the [Astryx workflow](11-ai-agents.md#astryx-workflow). Verify each checkpoint before
advancing. The counts estimate remaining Doctor findings. Review each finding individually and
report unexpected results promptly. Accessibility, security and privacy regressions block
acceptance.

| Step | Scope                                                                                             | Estimate |
| ---- | ------------------------------------------------------------------------------------------------- | -------: |
| 1    | Verify repository, dependencies, existing behavior and production build baseline.                 |       32 |
| 2    | Use [Avatar](07-ui-ux.md#avatars) in onboarding and profile settings.                             |       29 |
| 3    | Replace the [header](07-ui-ux.md#layout-and-typography) and guard unsaved edits across forms.     |       23 |
| 4    | Replace the [All projects illustration and message](07-ui-ux.md#all-projects-empty-state).        |       11 |
| 5    | Migrate [authentication forms](07-ui-ux.md#authentication-entry) and OTP validation.              |        7 |
| 6    | Migrate [profile](07-ui-ux.md#display-name), sessions and recovery codes.                         |        7 |
| 7    | Update [workspace settings](07-ui-ux.md#workspace-settings), time zones and conflict handling.    |        7 |
| 8    | Migrate [notifications and errors](07-ui-ux.md#notifications-and-errors) and confirmations.       |        5 |
| 9    | Migrate the [authentication boundary](07-ui-ux.md#authentication-boundary) and remove `form.css`. |        2 |
| 10   | Simplify [global styles](07-ui-ux.md#styles) and verify Neutral in both entry points.             |        0 |
| 11   | Complete regression, accessibility, security, styling and production Doctor checks.               |        0 |

Keep the shared `form.css` import until the recovery codes and authentication boundary have both
migrated. Audit source and tests for styling Doctor misses. Require zero Doctor failures, findings
and suppressions, zero custom CSS rules and zero application-authored inline styles.

Preserve the 166-test baseline (32 unit, 82 API and 52 browser tests) and add regression coverage
for changed behavior. Run `pnpm check`, all three [isolated suites](09-testing.md#local-test-runs)
with all four browser projects, and `pnpm build`. Run Doctor locally against the production build.
Complete the [UI checks](#ui-checks-before-each-milestone), including keyboard identification of
scrollable regions immediately after skipping. Report manual screen-reader and physical-device
coverage separately. Preserve all seven verification deferrals and the
[production reverse-proxy restriction](08-security.md#client-ip-handling).

Keep regression-prevention proposals separate. Keep changes local, unstaged and uncommitted through
independent review. Require explicit approval before opening a PR.

### Sub-milestone completion

Apply the [security verification workflow](08-security.md#security-verification) throughout each
milestone and before production.

For every sub-milestone, including M0, review the applicable skills and official documentation.
Verify architecture, configuration and security requirements. Pass relevant automated tests, type
checking and linting. Check affected UI and accessibility throughout development. Update
documentation, resolve blocking defects and report remaining risks and deferred work.

Deliver each workflow incrementally. Extend and retest earlier workflows as dependencies arrive. For
example, verify task deletion at M3, then retest with comments at M4 and milestone and idea
associations at M6. M7 and M9 consolidate earlier accessibility and security checks. After M9,
complete the [stable release review](01-product-vision.md#release-stages) before releasing `1.0.0`.
