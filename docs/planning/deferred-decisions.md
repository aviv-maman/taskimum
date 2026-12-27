# Taskimum deferred decisions

See the [planning index](../README.md) for current scope.

## Deferred decisions

Review the trigger before introducing each capability. Future candidates remain subject to
verification and approval.

| ID      | Subject and reason                                                                                                                                                                                                                                                                        | Revisit trigger                                                                                                                                                                                                                                                                                                                                                                                  |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DEF-001 | Team membership, additional workspaces, roles and assignments add authorization complexity. Keep agents separate from members.                                                                                                                                                            | After personal MVP, before shared access. Evaluate workspace membership, predefined roles and a single optional human assignee                                                                                                                                                                                                                                                                   |
| DEF-002 | RLS adds database policy complexity while services enforce isolation.                                                                                                                                                                                                                     | Before shared access, new database clients or changes to trust boundaries                                                                                                                                                                                                                                                                                                                        |
| DEF-003 | Keep one test runner to minimize tooling.                                                                                                                                                                                                                                                 | Mandatory post-MVP review, earlier if slow or inadequate. Compare Node test runner and Vitest with Vite                                                                                                                                                                                                                                                                                          |
| DEF-004 | Rich-text autosave, document folders, history, Git sync and collaborative editing complicate storage and conflict handling.                                                                                                                                                               | After basic document workflows reveal a specific need                                                                                                                                                                                                                                                                                                                                            |
| DEF-005 | Attachments and images require protected storage and cleanup.                                                                                                                                                                                                                             | After the MVP, before binary uploads, review the [storage candidates](#attachments). Verify Garage maintenance, licensing, security, ARM64 compatibility and resource use before adoption.                                                                                                                                                                                                       |
| DEF-006 | Manual persistent board order requires ranking and concurrency handling.                                                                                                                                                                                                                  | When status-based grouping and sorting prove insufficient                                                                                                                                                                                                                                                                                                                                        |
| DEF-007 | Allowing agents to delete comments through MCP and adding more tools would expand delegated permissions.                                                                                                                                                                                  | Review after M5 usage and before exposing ideas, milestones or documents.                                                                                                                                                                                                                                                                                                                        |
| DEF-008 | Connected repositories and automation need credentials, permissions and reliable jobs.                                                                                                                                                                                                    | Post-MVP when references and manual updates are insufficient                                                                                                                                                                                                                                                                                                                                     |
| DEF-009 | Real-time updates, background jobs and advanced monitoring add operational costs. Defer Sentry, OpenTelemetry, Prometheus and Grafana.                                                                                                                                                    | Review monitoring when [logs and health checks](10-development-workflow.md#monitoring-and-privacy) no longer suffice. Review real-time updates and jobs when refresh or synchronous operations become inadequate.                                                                                                                                                                                |
| DEF-010 | Public deployment, preview environments and stable SMTP depend on hosting. Verify [backup defaults](10-development-workflow.md#hosting-and-recovery-direction), storage capacity, manual retention, failure notification and acceptable data loss without enabling scheduling by default. | Before stable hosting or exposure. Verify the Pi environment, provider, isolation and recovery first                                                                                                                                                                                                                                                                                             |
| DEF-011 | Interactive API reference is unnecessary for initial generated contracts.                                                                                                                                                                                                                 | Post-MVP evaluate Scalar, keep Swagger UI out                                                                                                                                                                                                                                                                                                                                                    |
| DEF-012 | Advanced views, analytics, notifications, customization, global search and exports broaden MVP scope.                                                                                                                                                                                     | Reassess the [post-MVP list](01-product-vision.md#post-mvp-possibilities) against actual use after M9                                                                                                                                                                                                                                                                                            |
| DEF-013 | Exact OTP, cookie, rate limit and session parameters depend on provider and threat model.                                                                                                                                                                                                 | Review with authentication changes, account linking and external access                                                                                                                                                                                                                                                                                                                          |
| DEF-014 | Reassess [interface and CSS sorting](05-coding-conventions.md#sorting-actions) independently on Biome upgrades.                                                                                                                                                                           | Before enabling either action, verify the upstream fix in the CLI and VS Code. Reparse sorted single-line interfaces without a final semicolon. Check CSS fallbacks, shorthand precedence and rendered width with overlapping logical and physical properties.                                                                                                                                   |
| DEF-015 | Postgres.js is provisional pending authentication and deployment checks.                                                                                                                                                                                                                  | Verify [authentication ID generation](03-architecture.md#authentication-tables) on actual inserts. Recheck [pool behavior](04-configuration.md#postgresql-pool), connection lifetime, TLS and prepared statements on the deployment platform. Reconsider `pg` if compatibility fails.                                                                                                            |
| DEF-018 | HSTS duration and subdomain coverage depend on the deployment domain and reliable HTTPS.                                                                                                                                                                                                  | During HTTPS deployment, verify TLS and domain coverage before setting HSTS.                                                                                                                                                                                                                                                                                                                     |
| DEF-019 | Public pages could benefit from static HTML caching.                                                                                                                                                                                                                                      | If public pages are introduced, evaluate rendering and CSP separately from authenticated pages.                                                                                                                                                                                                                                                                                                  |
| DEF-020 | Astryx injects an inline `astryx-layer-slide-rules` stylesheet. Report-Only `style-src 'self'` flags it. A [Next.js nonce](https://nextjs.org/docs/app/guides/content-security-policy) does not cover arbitrary style attributes.                                                         | Before enforcement, verify a narrow policy for the positioning rules, retest themes and popovers, and check Lexical and drag interactions as introduced.                                                                                                                                                                                                                                         |
| DEF-021 | A language selector has no function while English is the only locale.                                                                                                                                                                                                                     | Introduce the selector when adding a second language.                                                                                                                                                                                                                                                                                                                                            |
| DEF-022 | External avatars introduce privacy and remote image risks. Uploads require storage and validation.                                                                                                                                                                                        | At M8, review GitHub avatars, required origins, Next.js `remotePatterns` and CSP `img-src` before allowing any hosts. After the MVP, revisit uploads, storage and image validation.                                                                                                                                                                                                              |
| DEF-023 | Persistent application caching adds invalidation and user isolation risks.                                                                                                                                                                                                                | Revisit only if measurements show repeated reads are a bottleneck. Verify freshness and isolation before introducing a shared cache.                                                                                                                                                                                                                                                             |
| DEF-025 | [Client IP forwarding](08-security.md#client-ip-handling) depends on which servers handle each request.                                                                                                                                                                                   | Verify trusted IP accounting across Next.js and Fastify. Before deployment, verify sender isolation and the complete proxy chain, reassess Fastify proxy trust and evaluate HTTP/2 at the reverse proxy.                                                                                                                                                                                         |
| DEF-027 | [Rate limits](08-security.md#rate-limiting) depend on normal traffic and abuse risks.                                                                                                                                                                                                     | Measure API traffic. Test thresholds and windows for authentication at M1 and agents at M5. Review IPv6 `/64` grouping under load and before deployment. Before production, reassess rate limits, the shared general API counter and [SMTP capacity](03-architecture.md#authentication-email-delivery) under bursts and degradation.                                                             |
| DEF-028 | In-memory counters are local to one instance.                                                                                                                                                                                                                                             | Before running multiple API instances, assess shared storage, including Redis.                                                                                                                                                                                                                                                                                                                   |
| DEF-029 | MCP clients may have different [cross-origin requirements](08-security.md#cross-origin-access) from the web app.                                                                                                                                                                          | At M5, check client types and origin validation requirements before allowing any cross-origin access.                                                                                                                                                                                                                                                                                            |
| DEF-030 | [Subdirectory hosting](04-configuration.md#environment-validation) adds complexity to routing, asset URLs, redirects and authentication callbacks.                                                                                                                                        | After the MVP, review self-hosting needs and test those flows under a base path before expanding support.                                                                                                                                                                                                                                                                                        |
| DEF-031 | [Authentication secret rotation](04-configuration.md#otp-secret-rotation) requires complete API and CLI isolation.                                                                                                                                                                        | Before production, verify coordinated maintenance, interrupted rotation and restoration. Reassess before requiring uninterrupted operation.                                                                                                                                                                                                                                                      |
| DEF-032 | The [37-second query timeout](04-configuration.md#postgresql-query-and-transaction-timeouts) is provisional. A silent connection can leave several writes unconfirmed.                                                                                                                    | Repeat [cancellation tests](09-testing.md#database-cancellation-tests) with real workflows. Reassess under realistic concurrency and against production resources and topology. Revisit [pool limits](04-configuration.md#postgresql-pool) under load and before deployment. Reconsider pipelining only if controlled tests show unacceptable interference or uncertain outcomes.                |
| DEF-033 | Multiple processes can multiply the total database connections.                                                                                                                                                                                                                           | Before adding background workers or multiple API instances, review [pool sizing](04-configuration.md#postgresql-pool) against PostgreSQL capacity and reserve room for administration.                                                                                                                                                                                                           |
| DEF-034 | Production domains depend on the deployment environment. Keep the existing development addresses and configure hosts through environment variables.                                                                                                                                       | During infrastructure planning, select the hosting provider if needed and the reverse proxy or managed equivalent based on cost and [network isolation](08-security.md#network-isolation). During deployment planning, choose the public domain and any subdomains before configuring DNS, TLS and authentication redirects.                                                                     |
| DEF-035 | Keep Fastify private for the MVP. External clients may need access through Next.js or a separate public API.                                                                                                                                                                              | At M5 for MCP and when planning external integrations, review client needs, authentication and access controls before proposing any public API exposure.                                                                                                                                                                                                                                         |
| DEF-037 | [Title and description version history](03-architecture.md#task-activity-records) can retain removed sensitive text and duplicate large documents.                                                                                                                                        | After the MVP, assess demand for recovery and define privacy and retention rules before storing revisions.                                                                                                                                                                                                                                                                                       |
| DEF-038 | The first baseline format and post-release upgrade strategy remain open. Disposable development data can be rebuilt, but real data must survive upgrades.                                                                                                                                 | Before storing important data or preparing the first release, whichever comes first, decide how to package the baseline, track applied changes and preserve data under the [production safeguards](10-development-workflow.md#production-migrations). Reconsider monitoring the migrations directory in [checkout and merge reminders](10-development-workflow.md#checkout-and-merge-reminders). |

## Open planning questions

- **Verification deferrals** — Keep all seven deferrals open. Their full list is unconfirmed. Check
  the available documentation and merged PRs before closing any item. Report gaps and preserve
  unresolved restrictions, including those not yet identified.
- **Database provisioning** — The
  [original provisioning failure](https://github.com/aviv-maman/taskimum/pull/22) on the configured
  local test database remains open and undiagnosed. Leave existing databases and access restrictions
  untouched. Passing [disposable runs](09-testing.md#local-test-runs) cannot establish the cause.
  Revisit before any proposed reuse of that database.
- **Recovery code repair policy** — Before public deployment, reassess whether a
  [fresh session](08-security.md#recovery-code-repair) should still permit repair after loss of
  email access or whether a new mailbox challenge is warranted.
- **Deletion versions and activity** — Before M2 define which operations advance project versions,
  then cover label and repository versions at M4. Clarify activity payloads for relationship and
  standalone link changes before M4.
- **First-use environment** — Before M3 real data, distinguish the durable database and sign-in
  channel from disposable development targets. Verify the
  [recovery test](09-testing.md#m3-recovery-test).
- **MCP scope** — Before M5 verify [tool boundaries](11-ai-agents.md#runtime-mcp-integration) for
  indirect access through task associations and activity, concurrent revocation and the effect of
  account recovery.

- **Editing agent permissions** — [Reconnecting](11-ai-agents.md#runtime-mcp-integration) keeps
  authorization and testing simpler. After the MVP, reconsider direct editing if users frequently
  change project access or permissions.
- **MCP authorization** — Before M5, select an OAuth 2.1 provider for
  [MCP connections](11-ai-agents.md#runtime-mcp-integration) under the
  [dependency policy](decisions.md#dependency-selection). Verify Fastify compatibility, token
  validation, project grants and immediate revocation.

- **Architecture review skill** — After M3, use real maintenance experience to decide whether
  [`improve-codebase-architecture`](https://github.com/mattpocock/skills/blob/main/skills/engineering/improve-codebase-architecture/SKILL.md)
  adds value beyond existing reviews. Check its companion skills, document writes and external HTML
  report resources against privacy and security rules.

- **[Cloudflare security audit skill](https://github.com/cloudflare/security-audit-skill)** — Defer
  because of overlap with Codex Security, potential model costs and execution permissions. Before a
  major release, reconsider only if an unmet audit need justifies a separate review of costs,
  isolation and the exact bundle.

- **SMTP delivery** — Before upgrading, recheck the newest eligible stable
  [Nodemailer release](02-technology-stack.md#authentication-dependencies), both
  [release age safeguards](04-configuration.md#workspace-toolchain) and
  [advisories](https://github.com/nodemailer/nodemailer/security/advisories), including
  [recipient handling](https://github.com/nodemailer/nodemailer/security/advisories/GHSA-ppgq-hq5v-jvjg)
  and the
  [SMTP authentication fix in 11.2.0](https://github.com/nodemailer/nodemailer/security/advisories/GHSA-6jq5-7362-344c).
  Keep the eight-hour wait without exceptions or downgrades. Recheck license, dependency footprint
  and bundled declarations. Require a frozen install, peer checks, audits and
  [SMTP integration tests](09-testing.md#product-coverage). Verify the
  [capacity policy](03-architecture.md#authentication-email-delivery) under suppression and delayed
  settlement. Reassess timeouts and concurrency from measurements under DEF-027.
- **Session cookie verification** — Run the [end-to-end checks](09-testing.md#product-coverage) for
  [Proxy and Fastify validation](08-security.md#session-cookies). Repeat through the production
  reverse proxy before deployment because intermediaries can change how cookie fields arrive.
- **Authentication verification** — Assess any supporting components under the
  [dependency policy](decisions.md#dependency-selection). Test sign-in and email verification
  independently. Verify password routes are absent, reject caller-supplied profile overrides and
  check registration and rate limits across entry points. Verify
  [POST renewal](08-security.md#session-lifetime-and-renewal) reaches the browser through the
  Next.js Route Handler.

- **Shared workspace tests** — When team collaboration is introduced, extend
  [personal workspace coverage](09-testing.md#product-coverage) to simultaneous authorized human
  edits, removal of project access, cross-author attribution and deletion of shared content. The MVP
  permits only one workspace owner without collaborators.
- **Appearance preferences** — Keep [appearance](07-ui-ux.md#appearance-preferences) browser-local.
  When account preferences are introduced, decide how device and account choices interact before
  adding PostgreSQL storage and signed-in device synchronization. Revisit live cross-tab updates if
  reloads prove insufficient and additional themes if Neutral no longer meets user needs.
- **View preferences** — Before saving [view preferences](03-architecture.md#view-preferences),
  define their schema and cleanup so settings remain isolated by user and project.
- **Document attribution** — Review both
  [document user references](03-architecture.md#document-storage) during account deletion planning
  to preserve shared content. Define attribution for AI edits when reviewing
  [MCP permissions](11-ai-agents.md#runtime-mcp-integration).
- **Milestone creator** — During account deletion planning, decide how the
  [creator foreign key](03-architecture.md#milestone-storage) should handle deletion without losing
  shared milestones. When defining [MCP permissions](11-ai-agents.md#runtime-mcp-integration),
  review attribution for milestones created through an AI connection.
- **Idea creator** — During account deletion planning, decide how the
  [creator foreign key](03-architecture.md#idea-storage) should handle deletion without losing
  shared ideas. When defining [MCP permissions](11-ai-agents.md#runtime-mcp-integration) for ideas,
  review AI attribution so agent-created ideas remain distinguishable from direct user actions.
- **Additional idea indexes** — Keep the [three planned indexes](03-architecture.md#idea-indexes)
  until measured query performance justifies more. Revisit `created_at` for creation-date sorting,
  `status` for filtering and `archived_at` for the archived view. Review `created_by_user_id` during
  account deletion planning.
- **Additional idea association indexes** — Omit separate indexes on `idea_id`, `task_id` and
  `created_at`. Reassess if measured queries show a gap in the
  [two planned indexes](03-architecture.md#idea-association-indexes) and the benefit justifies extra
  storage and write costs.
- **Additional idea filters** — After the MVP, revisit creator, creation and modification date
  ranges, linked task presence and saved filter presets if larger projects need more than the
  [initial filters](06-product-requirements.md#idea-filters). Defer the extra controls and query
  complexity until then.
- **Additional idea sorting** — Keep [idea sorting](06-product-requirements.md#idea-sorting) limited
  to dates for the MVP. Revisit if users need another way to prioritize ideas that date sorting
  cannot address.
- **Milestone status history** — Revisit if reporting needs previous completion or cancellation
  dates. The [current status timestamps](03-architecture.md#milestone-status-timestamps) clear on
  reopening, so earlier transitions would require separate history.
- **Milestone timeline** — Keep assignment changes in
  [task activity](03-architecture.md#task-activity-records) for the MVP. Revisit a separate timeline
  after the MVP if users need to review changes across a milestone in one place.
- **Unassigned task filtering** — The [partial milestone index](03-architecture.md#task-indexes)
  saves space by excluding unassigned tasks. Reconsider a full index if measurements show that
  filtering unassigned tasks is slow.
- **Additional milestone indexes** — Revisit the
  [initial indexes](03-architecture.md#milestone-indexes) only if measurements show slow queries.
  Assess `target_date` for default sorting, `status` for filtering, `created_at` or `updated_at` for
  the corresponding date sort and `archived_at` for archive queries. Avoid extra storage and write
  costs without a measured benefit.
- **Additional milestone filters** — Revisit date ranges and saved presets after the MVP if teams
  regularly need date windows or repeat complex
  [filter combinations](06-product-requirements.md#milestone-filters). Defer extra controls and
  preset storage until then.
- **Custom milestone statuses** — Revisit the
  [fixed transitions](06-product-requirements.md#milestone-status-transitions) after the MVP if
  teams need different workflows. Define how custom statuses affect completion and overdue
  calculations before changing the enum.
- **Custom idea statuses** — Revisit [idea status storage](03-architecture.md#idea-storage) after
  the MVP if teams need different workflows. The fixed enum provides one shared set of statuses.
- **Document composite key** — Omit `UNIQUE (project_id, id)` and its index from
  [document storage](03-architecture.md#document-storage). Revisit if a future relationship needs a
  composite foreign key to enforce project isolation.
- **Bulk Markdown import** — Reconsider
  [single-file import](06-product-requirements.md#markdown-transfer) after the MVP if users migrate
  document collections. Address per-file conflicts, validation and partial failures before adding
  batches.
- **Document replacement** — Reconsider explicit replacement through
  [Markdown import](06-product-requirements.md#markdown-import-titles) after the MVP alongside
  document history and recovery under DEF-004. Replacing existing content can destroy edits without
  a recovery path.
- **Document scope and sharing** — After the MVP, revisit
  [project-only documents](06-product-requirements.md#documents) if teams need shared workspace
  knowledge, restricted documents or public links. Review access inheritance, accidental disclosure
  and revocation before introducing broader or narrower access.
- **Cross-project milestones** — Revisit [project scope](06-product-requirements.md#milestones) if
  teams need to coordinate a shared milestone across projects. Resolve permissions and progress
  visibility across projects before expanding scope.
- **Workspace-level ideas** — Revisit [project scope](06-product-requirements.md#ideas) only if
  teams need to collect ideas outside a single project. Review permissions and cross-project task
  links together before expanding scope.
- **Local cookie isolation** —
  [Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins)
  accepts localhost subdomains in development.
  [Node lookup](https://nodejs.org/api/dns.html#dnslookuphostname-options-callback) can still return
  `ENOTFOUND` on Windows. Test sign-in, sign-out,
  [browser navigation](09-testing.md#browser-test-servers), exact trusted origins and cookie
  isolation because [cookies span ports](https://www.rfc-editor.org/rfc/rfc6265.html#section-8.5).
- **Session caching** — Reconsider [caching](08-security.md#session-cookies) only if measurements
  show session lookups are a database bottleneck and the proposed design demonstrably preserves
  immediate revocation, including after recovery, and both expiration limits.

- **Browser mutation protection** — Reassess [CSRF tokens](08-security.md#csrf-protection) before
  cross-origin clients, OAuth callbacks or any exception to mandatory origin validation. Verify
  [cookie isolation](08-security.md#session-cookies) behind the actual reverse proxy before
  deployment.

- **Persistent cleanup contention** — A lock timeout late in
  [scheduled cleanup](08-security.md#scheduled-cleanup) rolls back the entire run. Repeated
  contention can stall deletion across daily runs and delay sign-ins that need the same OTP rows.
  Reassess the [cleanup timeouts](04-configuration.md#cleanup-timeouts) before production or sooner
  if rollbacks recur, the backlog grows or sign-ins slow during cleanup. Repeat the
  [contention and backlog test](../../apps/api/tests/integration/cleanup-performance.test.ts) under
  representative load.

- **Timestamp triggers** — Keep [timestamp updates](05-coding-conventions.md#postgresql) explicit
  for simplicity. Reconsider
  [PostgreSQL triggers](https://www.postgresql.org/docs/current/sql-createtrigger.html) if updates
  are missed or before another service or script starts writing directly to the same tables.

- **Regular user recovery** — At M8, evaluate whether previously enrolled passkeys or linked GitHub
  accounts can safely restore access after
  [both MVP recovery methods are lost](08-security.md#regular-user-recovery). Verify account
  ownership before allowing a replacement email.

- **Personal workspace uniqueness** — Before enabling multiple workspaces per owner or ownership
  transfers, revise [`UNIQUE (owner_user_id)`](03-architecture.md#workspace-ownership) to preserve
  one personal workspace per account while allowing shared workspaces.
- **Timed deadlines** — Revisit [date-only deadlines](03-architecture.md#task-due-dates) after the
  MVP if users need specific hours. Define time zone and daylight saving behavior before supporting
  times.
- **Task activity time** — Revisit a separate `last_activity_at` if users need to sort by recent
  discussions or other activity excluded from
  [task modification time](03-architecture.md#task-timestamps).
- **Custom priorities** — After the MVP, revisit
  [priority storage](03-architecture.md#task-priority) if teams need their own levels or ordering. A
  fixed enum provides one shared set of values.
- **Custom task statuses** — After the MVP, revisit [status storage](03-architecture.md#task-status)
  if teams need configurable workflows. A fixed enum cannot represent different status lists per
  workspace.
- **Custom task types** — After the MVP, if workspaces need their own types, evaluate a lookup table
  before extending the [fixed list](03-architecture.md#task-types). Removing enum values requires a
  migration.
- **Task link ordering** — Revisit [consecutive positions](03-architecture.md#standalone-task-links)
  only if performance testing shows that renumbering creates significant write or lock contention.
- **Repository indexes** — During performance testing, review query plans with the
  [initial repository indexes](03-architecture.md#repository-indexes). Defer standalone indexes on
  `project_id`, `url`, `created_at` and `updated_at` unless measured benefits justify storage and
  write costs.
- **Label indexes** — During performance testing, check query plans with the
  [initial label indexes](03-architecture.md#label-indexes). Defer standalone indexes on
  `project_id`, `color`, `created_at` and `updated_at` unless measured gains justify storage and
  write costs.
- **Task indexes** — Defer extra indexes for status, priority, due date, creation time, archived
  tasks and search. During performance testing, compare query plans with the
  [initial task indexes](03-architecture.md#task-indexes) and add indexes only where measured gains
  justify storage and write costs.
- **Task relationship indexes** — Defer standalone indexes on `project_id`, `type` and `created_at`.
  During performance testing, check query plans with the
  [existing indexes](03-architecture.md#task-relationship-indexes) before adding storage and write
  costs.
- **Project indexes** — During query performance testing and before scaling to larger workspaces,
  review the [initial indexes](03-architecture.md#project-indexes) against actual query plans. Defer
  standalone indexes on `workspace_id`, `status`, `archived_at`, `created_at`, `updated_at`,
  `completed_at` and `canceled_at` until measured benefits justify storage and write costs.
- **Project name comparison** — Before M2 finalize
  [Unicode comparison](https://www.postgresql.org/docs/current/functions-string.html) and test the
  [index expression](03-architecture.md#project-name-uniqueness) with the UUID, transformed byte
  limit and [B-tree overhead](https://www.postgresql.org/docs/19/btree.html). Case folding can
  change length and normalization. Verify users can identify archived name conflicts and resolve
  them.
- **Project icons and colors** — During UI design, choose the
  [icon list and color palette](07-ui-ux.md#project-icons-and-colors) after checking visual
  consistency and contrast in both themes. Include the approved defaults.
- **Project status history** — After the MVP, revisit a transition history if reporting needs
  earlier completion or cancellation dates. The
  [current timestamps](03-architecture.md#project-timestamps) cannot reconstruct past transitions.
- **Project key storage** — Before enabling workspace deletion, revisit `ON DELETE RESTRICT` on
  [key reservations](03-architecture.md#project-key-reservations). Retained keys block deletion even
  after the last project is gone. Define cleanup that prevents old links from resolving to unrelated
  tasks.
- **Workspace deletion** — Before enabling deletion after the MVP, define how owners find
  [remaining projects](06-product-requirements.md#workspaces-and-projects), including archived ones,
  and how deleting a personal workspace affects the one-workspace-per-account rule.
- **Workspace ownership transfer** — When planning team collaboration after the MVP, define handover
  permissions and decide whether the former owner keeps access. Preserve
  [one owner](03-architecture.md#workspace-ownership) throughout the transfer.
- **Application ownership transfer** — Revisit after the MVP when an installation needs to change
  owners. Define how both parties verify the handover without leaving the installation
  [without an owner](08-security.md#owner-account-protection).
- **Additional administrators** — Keep
  [application administration](08-security.md#application-administration) simple for the MVP.
  Revisit multiple administrators, custom roles and a permission editor when an installation needs
  delegated administration.

- **macOS CI** — Start with [Windows and Linux](10-development-workflow.md#ci-runners) to cover
  daily development and hosting. Revisit macOS checks if contributors report platform-specific
  problems or macOS becomes a supported development target.

- **Signed commits** — Leave signing optional in
  [Protect main](10-development-workflow.md#version-control) to avoid extra contributor setup.
  Revisit if identity verification needs change or before requiring signing from contributors.

- **GitHub issue management** — Defer Discussions and Projects to keep
  [issue management](10-development-workflow.md#github-issue-management) simple. Revisit Discussions
  if recurring questions crowd out actionable issues and Projects if milestones no longer meet
  coordination needs. Reconsider additional labels and automation when issue volume makes manual
  triage difficult.

- **Additional contributor templates** — Keep the
  [initial forms and PR template](10-development-workflow.md#contributor-guidance-and-templates)
  simple. Revisit when recurring submissions need information the existing templates miss.

- **Compatibility enforcement** — The MVP uses a
  [manual checklist](10-development-workflow.md#release-and-deployment-compatibility-checklist) to
  keep the workflow simple. When automating releases or deployments, enforce the corresponding
  checks automatically before that operation proceeds.
- **Security update notifications** — After the MVP, assess whether users need email subscriptions
  or in-app update notifications beyond the
  [primary channels](10-development-workflow.md#security-update-communication). Defer both to avoid
  adding subscription management and update checks to the MVP.
- **Release support** — Before `1.0.0`, revisit the
  [MVP security support policy](10-development-workflow.md#supported-versions). Weigh the difficulty
  of upgrading against the cost of maintaining and testing fixes for older releases, including
  possible LTS.

- **Post-merge CI** — Before enabling automated deployments, reconsider running
  [CI after merges](10-development-workflow.md#ci). Decide whether to check every merge or only
  deployment candidates so the exact commit being deployed passes verification without unnecessary
  repeat runs.

- **CI caching** — Reassess the [pnpm store cache](10-development-workflow.md#ci-caching) if
  installations consistently exceed 15 seconds or registry failures recur. Compare representative
  runs before adding cache maintenance. Revisit Next.js and TypeScript caches if measured savings
  justify the setup and isolation requirements.

- **Renovate PR access** — Before relying on automation, confirm the
  [GitHub App installation and repository access](10-development-workflow.md#dependency-updates).
  Check the Dependency Dashboard after the first successful repository run. On the first automated
  PR, verify creation under
  [Collaborators only](10-development-workflow.md#contributor-guidance-and-templates) and confirm
  [all three required jobs](10-development-workflow.md#main-ci-jobs) run. Keep repository
  protections in place if verification fails.

- **Renovate compatibility** — On the first eligible dependency update, verify
  [release age handling](https://docs.renovatebot.com/configuration-options/#minimumreleaseagepackagemanagersync)
  alongside pnpm. Confirm the first monthly lockfile refresh works without a release timestamp. On
  the first applicable vulnerability alert, verify that
  [security updates](10-development-workflow.md#security-updates) bypass the weekly schedule while
  pnpm keeps its age check.

- **GitHub Actions advisory monitoring** — Keep the
  [manual review](10-development-workflow.md#ci-security) for the three external actions. Offline
  checks cannot run
  [zizmor's advisory check](https://docs.zizmor.sh/audits/#known-vulnerable-actions). Before
  automating, verify exact commit coverage, token permissions, public repository compatibility,
  scheduling, reliable notifications and zero additional cost.

- **Workflow dependency lockfiles** — Keep full SHA pins.
  [GitHub lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)
  verify repository identity and pin nested actions. The current actions have no nested actions.
  Recheck
  [Renovate compatibility](https://docs.renovatebot.com/modules/manager/github-actions/#github-actions-lockfile-actionslock)
  given its preview warning. Verify advisory coverage separately.

Reassess these two decisions independently when Renovate becomes operational, when adding external
actions (especially composite actions), when GitHub or Renovate substantially improves lockfile
support, if manual monitoring becomes unreliable, and before production deployment.

- **Rebase reminders** — Defer [`post-rewrite`](https://git-scm.com/docs/githooks#_post_rewrite) for
  the MVP. The five hooks cover the current workflow. If rebases become frequent or leave local
  dependencies, skills, configuration or migrations out of sync, reconsider extending the
  [shared reminders](10-development-workflow.md#checkout-and-merge-reminders) to rebases.

- **Environment synchronization** — Reconsider `pnpm env:sync` if manual updates repeatedly cause
  mistakes or if frequent template changes justify automation. Keep
  [environment checks](10-development-workflow.md#environment-checks) read-only. Any future
  synchronization must be explicit and offer a dry-run preview before writes. Preserve existing
  values and quoting, add missing entries and restore template order, comments and spacing. Report
  obsolete entries without deleting them. Stop on duplicate keys or ambiguous input. Test value
  preservation with synthetic credentials.

- **React component tests** — Revisit [isolated testing](09-testing.md#react-component-testing) when
  a complex component such as the rich-text editor or task creation dialog needs focused coverage
  beyond E2E tests. Evaluate
  [Playwright component testing](https://playwright.dev/docs/test-components) and its browser and
  gallery setup before adding the first `.test.tsx` file.

- **Playwright parallelism** — Reassess unit test runtime when the suite grows. Before increasing
  [worker counts](09-testing.md#playwright-parallelism) for browser or database tests, verify
  concurrent runs cannot interfere through shared accounts, fixtures or database state.

- **Playwright artifacts** — Before enabling uploads, review
  [artifact exposure](https://playwright.dev/docs/ci-intro) in public CI. Check who can download
  artifacts and whether reports, traces or screenshots contain credentials, session data or
  sensitive content.

- **Scaling** — For DEF-034 and DEF-035, compare `host.com/api/v1/tasks` and `api.host.com/v1/tasks`
  during deployment planning and before opening external access. Evaluate independent scaling, proxy
  overhead, authentication and client needs. If a dedicated API subdomain is adopted, prefer public
  `/v1/tasks` mapped to the existing Fastify route `/api/v1/tasks`.

- **Rich-text storage and validation** — Reassess
  [description limits](03-architecture.md#task-descriptions) and
  [document limits](03-architecture.md#document-size-limits) during Lexical performance testing, the
  [skills review](11-ai-agents.md#development-skills) and whenever usage reveals a problem. Test
  editing and saving heavily formatted content near both limits. During database design, define
  [Lexical content](03-architecture.md#rest-and-data) format versioning, migrations and plain-text
  extraction for search so stored content remains usable across editor upgrades. During security
  design, set validation rules and size limits for other rich-text fields to bound resource usage.
- **Email and telephone links** — Revisit `mailto:` and `tel:` for
  [task links](08-security.md#task-link-security) if users need direct email or calling actions.
  Review scheme-specific validation and external app behavior before enabling either.

- **Account controls** — At M8, review `disabled_at` for temporary suspension and consider `status`
  only if distinct account states require it. Decide whether to use `deleted_at` when defining
  deletion and retention rules.
- **User activity** — Revisit `last_seen_at` only if a feature needs activity tracking, weighing
  privacy and database writes. Keep [`email_verified`](03-architecture.md#users) alone unless an
  audit requirement calls for `email_verified_at`.

- **Session credentials** — Verify the [binary mapping](03-architecture.md#sessions) in generated
  migrations and PostgreSQL round trips at M1. Reassess
  [storage](08-security.md#session-token-storage) before changing authentication transports or
  storage, on material risk changes and before production deployment. Reassess
  [cookie signing](08-security.md#session-cookies) if the credential format, trust boundaries or
  session storage model changes.

- **Security event design** — At M1, verify
  [INET compatibility](03-architecture.md#ip-address-columns) with Drizzle and Postgres.js,
  including conversion of missing or empty addresses to null. During security review, assess
  database enforcement of [security event deletion limits](04-configuration.md#postgresql-roles),
  including row-level security, because the runtime role can delete any row. After the MVP,
  reconsider tracking targeted accounts separately from verified actors if users need to see
  [failed sign-ins](08-security.md#security-events). A submitted email cannot identify the actor.
  During implementation, choose the [suppression cache](08-security.md#security-events) size and
  behavior at capacity based on memory limits and expected traffic. Before running multiple backend
  instances, reassess shared storage because each instance has an independent cache. Reassess the
  [15-minute suppression window](08-security.md#security-events) during security and load testing
  because many distinct IPs can still generate large event volumes. Before public deployment, review
  retention and erasure obligations for [security events](08-security.md#security-events) that
  retain UUIDs and IP addresses after account deletion. Reassess IP collection and retention during
  security and [skills reviews](11-ai-agents.md#development-skills). Verify proxy handling under
  DEF-025 and backup retention under DEF-010 before public deployment.
- **Post-MVP monitoring** — Review suspicious sign-in alerts, new device detection and event export
  after the MVP. Reconsider geographic anomaly detection, an administrative security dashboard and
  external monitoring only if incident response needs justify additional data access and complexity.

- **User-agent parsing** — Reconsider Bowser under the
  [dependency policy](decisions.md#dependency-selection) only if
  [simple matching](03-architecture.md#device-labels) misidentifies devices often enough to hinder
  session recognition.

- **Sessions** — At M1 verify the [device columns](03-architecture.md#device-labels) work in both
  tables and raw user-agent values are never stored. Review remaining field validation. Under
  DEF-013, verify [freshness enforcement](08-security.md#recent-authentication) on protected
  endpoints and repeat when adding account controls.

- **Interrupted authentication** — Revisit
  [transaction status tracking](https://www.postgresql.org/docs/19/functions-info.html) if
  [bounded reconciliation](03-architecture.md#interrupted-authentication) and fresh authorization
  prove insufficient. Before production, reassess durable event and notification delivery if
  reliability requirements increase. Interruptions can leave gaps.
- **Replacement delivery** — Reassess
  [undelivered session retention](08-security.md#interrupted-reauthentication) before production
  deployment and during relevant authentication security reviews.
- **Web Locks** — Verify [cross-tab authentication](03-architecture.md#cross-tab-authentication) and
  [sign-out after replacement](08-security.md#interrupted-reauthentication) without locks.
  Reconsider the [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
  only if browser race tests demonstrate a concrete need. Check browser compatibility before
  adoption.

- **OTP accounting** — Keep DEF-013 open through
  [runtime verification](09-testing.md#product-coverage). Reassess
  [limits](08-security.md#otp-rate-limits) against shared networks, measured delivery times,
  provider quotas and abuse risks.

- **Provider accounts** — At M8, finalize [provider accounts](03-architecture.md#accounts), select
  passkey and GitHub sign-in components and verify provider identifier requirements. Limits vary by
  provider. Before M8, decide how to revoke GitHub authorization on unlinking or user deletion. A
  local cascade only deletes database rows. When designing repository integrations, reassess the
  one-account-per-provider limit separately from repository access needs. Before enabling GitHub
  sign-in at M8, verify [token minimization](08-security.md#oauth-token-storage), encryption
  coverage, provider-specific token, expiry and scope validation. Revisit permissions and retention
  if repository integrations require ongoing GitHub access.

- **Task search** — Keep [project search](06-product-requirements.md#task-search) simple. Evaluate
  [`pg_trgm`](https://www.postgresql.org/docs/current/pgtrgm.html) if measured title search
  performance is inadequate. Revisit document and global search after the MVP based on actual use.
- **Extended search** — After the MVP, assess description search, typo tolerance and full-text
  search together for [tasks](06-product-requirements.md#task-search),
  [ideas](06-product-requirements.md#idea-search) and
  [milestones](06-product-requirements.md#milestone-search). Use actual search needs to justify the
  work of extracting Lexical text and supporting more complex queries.

- **Comment size limits** — Reassess
  [comment limits](06-product-requirements.md#comments-and-activity) during performance testing and
  the [skills review](11-ai-agents.md#development-skills). Check that detailed human and AI comments
  fit and that timelines remain responsive near the limits.
- **Comment deletion** — Revisit [permanent deletion](03-architecture.md#comment-deletion) before
  introducing threaded replies, moderation or recovery. These features may require preserving
  conversation structure or defining a retention period.
- **Comment edit timestamp** — Omit `edited_at` in the MVP. Reassess
  [body-only timestamps](03-architecture.md#task-comment-storage) during the
  [skills review](11-ai-agents.md#development-skills) and before moderation, administration or
  account deletion needs separate metadata modification times. Before changing the meaning of
  `updated_at`, verify historical data and consider copying it to `edited_at` for edited comments
  only.
- **Additional task activity indexes** — Revisit
  [activity indexes](03-architecture.md#task-activity-indexes) on `actor_user_id` during account
  deletion planning and `agent_connection_id` during connection lifecycle planning. Assess
  `event_type` when filtering by event type is needed and `changes` when queries search inside the
  JSON payload.
- **Activity attribution after account deletion** — Keep the
  [required actor UUID](03-architecture.md#activity-authorship). Defer the foreign key deletion rule
  until the full account deletion workflow is designed. Review human and AI attribution, privacy and
  retention together with comments. Evaluate preserving shared history with “Deleted user” while
  addressing retained identifiers. Recheck during the
  [skills review](11-ai-agents.md#development-skills). Any change requires approval.
- **Comment attribution after account deletion** — Keep
  [`author_user_id UUID NOT NULL`](03-architecture.md#comment-authorship) until the full account
  deletion workflow is defined. Before finalizing comment foreign keys or enabling permanent
  deletion, review retention and erasure requirements because comment text may contain personal
  data. Evaluate preserving shared-workspace conversations while unlinking the deleted account,
  showing “Deleted user” or “AI agent · via Deleted user” and preventing anyone from inheriting edit
  access. Determine how to preserve human versus AI attribution and when inactive connection records
  can be removed. The proposed behavior and any schema changes require approval.
- **Edit conflicts** — Before implementing each edit flow, identify the ordinary fields needing
  [original-value checks](03-architecture.md#concurrent-edits). Flag cases where a change followed
  by a reversal must be detected. Defer automatic merging and real-time collaborative editing until
  after the MVP. Automatic merging can change user intent. Revisit if manual resolution for
  [descriptions](07-ui-ux.md#task-description-conflicts) or
  [documents](07-ui-ux.md#document-edit-conflicts) becomes burdensome or when planning collaborative
  editing under DEF-004.

- **Idempotency keys** — At M5, assess whether repeated agent requests or lost responses justify
  request tracking, storage and expiration.
  [Submission safeguards](03-architecture.md#duplicate-submissions) cannot prevent all duplicate
  creations after a lost response.

- **Backend shutdown timeout** — During infrastructure planning, set a maximum
  [shutdown duration](03-architecture.md#backend-startup-and-shutdown) using expected request
  durations and the termination grace period allowed by the hosting environment.

- **Transaction retry limits** — During PostgreSQL concurrency testing, measure recovery rates and
  added latency under contention. Reassess the
  [attempt limit and delays](03-architecture.md#transaction-retries) against those results.

- **Product performance targets** — During the architecture review, define realistic workloads and
  reference hardware. Use them during the testing review to set measurable targets for everyday
  interactions.

- **Security** — Verify the first-owner setup boundary, provider trust, invitation delivery and
  OAuth integration before the relevant milestone. Report any conflict with the passwordless plan.

## Conditional designs preserved for later

### Repository integration

Revisit provider-specific fields on [repository references](03-architecture.md#project-repositories)
when planning Git integrations. The MVP only stores references and needs no provider identification.
Revisit [SSH clone addresses](https://git-scm.com/docs/git-clone#_git_urls) if Git integrations need
clone operations. The MVP only needs links users can open in a browser.

| Area                           | Plan                  |
| ------------------------------ | --------------------- |
| GitHub sign-in                 | OAuth App             |
| Repository integration         | GitHub App            |
| Initial repository permissions | Read-only             |
| Repository selection           | User-controlled       |
| API library                    | Octokit               |
| PAT support                    | Not planned initially |
| Initial synchronization        | Manual refresh        |
| Background synchronization     | Later with pg-boss    |
| Webhooks                       | Later                 |
| Self-hosted credentials        | Installation-specific |
| Public deployment              | Not required          |

### Workflow automation

| Area                            | Plan                                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Automation included in core MVP | No                                                                                                                                                                              |
| Activity attribution            | Before introducing scheduled actions without a responsible user, revisit the [required user](03-architecture.md#activity-authorship) and define how to identify the automation. |
| Automation model                | Trigger → Conditions → Actions                                                                                                                                                  |
| Scope                           | Project-level                                                                                                                                                                   |
| Rule builder                    | Simple form-based interface                                                                                                                                                     |
| Conditions                      | Simple AND conditions initially                                                                                                                                                 |
| Execution                       | Asynchronous background jobs                                                                                                                                                    |
| Job library                     | pg-boss, subject to verification                                                                                                                                                |
| Storage                         | PostgreSQL                                                                                                                                                                      |
| Execution history               | Required                                                                                                                                                                        |
| Predefined automation templates | Later                                                                                                                                                                           |
| Visual workflow editor          | Deferred                                                                                                                                                                        |
| AI-powered automation           | Deferred                                                                                                                                                                        |
| External workflow engines       | Not required                                                                                                                                                                    |

### Background jobs

Revisit the [initial approach](02-technology-stack.md#background-processing) when application work
needs reliable retries, scheduled execution or processing independent of HTTP requests.

| Area                      | Plan                                       |
| ------------------------- | ------------------------------------------ |
| Background job technology | pg-boss, pending verification              |
| Infrastructure            | Existing PostgreSQL                        |
| Initial worker            | Same Node.js process                       |
| Future worker             | Separate process when justified            |
| Job organization          | Feature-owned handlers                     |
| Job validation            | Zod where appropriate                      |
| Reliable enqueueing       | Shared transaction preferred               |
| Transactional outbox      | Only if necessary                          |
| Internal communication    | Direct service calls                       |
| Scheduling                | pg-boss for application jobs               |
| Infrastructure scheduling | Independent Pi configuration               |
| Retries                   | Native, bounded and operation-specific     |
| Idempotency               | Required where duplicate execution matters |
| Authorization             | Enforced during relevant job execution     |
| Queue isolation           | Per application                            |

### Real-time updates

| Area                                 | Plan                                                                                                                                                                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial synchronization              | Native Next.js refresh and revalidation                                                                                                                                                                                                             |
| Automatic refresh and client caching | At M5, check how quickly MCP changes become visible, including refresh on focus. At M7, check Kanban consistency after moves and external changes. Reconsider client caching if manual refresh leaves stale views or repeated requests slow the UI. |
| Real-time technology                 | Socket.IO preferred, compare with SSE                                                                                                                                                                                                               |
| Introduction                         | When justified by actual workflows                                                                                                                                                                                                                  |
| Real-time mutations                  | Continue using REST and MCP                                                                                                                                                                                                                         |
| Event payloads                       | Lightweight invalidation notifications                                                                                                                                                                                                              |
| Event publishing                     | After successful transaction commit                                                                                                                                                                                                                 |
| Authentication                       | Existing authentication architecture                                                                                                                                                                                                                |
| Subscriptions                        | Authorized project-level access                                                                                                                                                                                                                     |
| Reconnection                         | Refresh authoritative data                                                                                                                                                                                                                          |
| Unsaved drafts                       | Preserve and detect conflicts                                                                                                                                                                                                                       |
| Persistent event replay              | Deferred                                                                                                                                                                                                                                            |
| Collaborative editing                | Deferred                                                                                                                                                                                                                                            |
| Redis                                | Not initially                                                                                                                                                                                                                                       |
| Additional infrastructure            | None initially                                                                                                                                                                                                                                      |

### Attachments

| Area                       | Plan                             |
| -------------------------- | -------------------------------- |
| Object storage             | Garage, pending verification     |
| Storage protocol           | S3-compatible API                |
| SDK                        | AWS SDK for JavaScript           |
| Infrastructure             | Shared Raspberry Pi service      |
| Isolation                  | Separate buckets and credentials |
| Text content               | PostgreSQL                       |
| Binary content             | Object storage                   |
| Uploads                    | Direct presigned uploads         |
| Downloads                  | Authorized presigned URLs        |
| Bucket visibility          | Private                          |
| Object keys                | Backend-generated identifiers    |
| Metadata                   | PostgreSQL                       |
| Frontend uploads           | Native browser APIs              |
| Lexical images             | Attachment references            |
| Cleanup                    | pg-boss                          |
| Dedicated upload framework | None initially                   |
| Implementation             | Post-MVP                         |
