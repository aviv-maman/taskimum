# AI agents, MCP and skills

## Development skills

Codex must assess every decision and configuration value across all twelve topics, including
provisional choices. Use relevant security-reviewed free skills and current official documentation.
Check whether each choice still fits Taskimum and follows applicable best practices. If no suitable
skill is available, continue with primary sources and flag verification gaps. Report coverage,
unresolved risks and recommended changes with evidence and trade-offs. Obtain approval before
material changes. Include security, authentication, CSP, permissions, data handling and deployment.

Before implementation and at each relevant milestone, check current availability, upstream
ownership, licensing, instructions, bundled scripts, permissions and compatibility. Verify each
planned skill individually. Avoid overlapping tools. This list does not authorize installation or
execution.

Use the [Vercel Skills CLI](https://github.com/vercel-labs/skills#lock-file-content-hash) for
project-local skills in `.agents/skills/`. Follow the
[free-only skills policy](../../AGENTS.md#cost-policy). Review security before installation or
updates. Pin reviewed versions, record source commits and verify locked content hashes. Avoid global
installation. Disable automatic installation, updates and always-on third-party hooks initially. Set
`DISABLE_TELEMETRY=1` for [Skills CLI operations](https://github.com/vercel-labs/skills#telemetry).
This also disables external security-audit requests, so independently inspect the exact skill
contents before use. Restore manually from the committed root `skills-lock.json` with
`skills install --frozen-lockfile`.

### Skill lockfile

Check for skill updates manually. Never schedule checks or trigger them through CI, Git hooks or
package installation. Keep skill installation and updates manual.

Require a dedicated root `skills-lock.json` for third-party project skills, separate from
`pnpm-lock.yaml`. Review each skill update independently, including changes bundled with dependency
upgrades. Do not grant [pnpm skill permissions](https://pnpm.io/agent-skills), enable automatic
linking or install duplicate copies. If a skill cannot be locked and restored reproducibly, use
official documentation and report the blocker.

Reserve the `taskimum-` prefix for skills authored in this repository. Use lowercase kebab-case, for
example `.agents/skills/taskimum-review/SKILL.md`. The
[skill name](https://agentskills.io/specification) must match its directory. The
[Git ignore rules](../../.gitignore) exclude other skill directories by default.

| File or directory                                 | Commit?                          |
| ------------------------------------------------- | -------------------------------- |
| `AGENTS.md`                                       | Yes                              |
| `docs/development/skills.md`                      | Yes                              |
| `skills-lock.json`                                | Yes                              |
| Our own project-specific skills                   | Yes                              |
| Downloaded third-party skills                     | No, restore through the lockfile |
| Personal/global skills                            | No                               |
| Next.js and Astryx blocks in `apps/web/AGENTS.md` | Yes                              |
| Temporary agent output and caches                 | No                               |

Maintain the [root instructions](../../AGENTS.md#development-skills) and
[skill guide](../development/skills.md) as each milestone adds skills. Include purpose, source,
milestone, security review, installation, verification, when to use or skip the skill and how to
handle missing or conflicting guidance.

### Implementation readiness

Use this sequence for the M0.1 readiness review. Follow the
[current milestone](../README.md#current-topic) for subsequent work.

1. Read all twelve planning topics, the policy guide and deferred decisions.
2. Verify the development environment, current dependency versions and compatibility.
3. Investigate and security-check the skills needed initially.
4. Install only approved, verified initial skills and create the [skill lockfile](#skill-lockfile).
5. Prepare `AGENTS.md` and `docs/development/skills.md` for implementation.
6. Reassess every decision and configuration value under the
   [development skills rules](#development-skills) using relevant skills and official documentation.
7. Complete the [security review and threat modeling](#security-skills).
8. Present a concise readiness report in chat. Group findings into **Confirmed**, **Recommended
   changes**, **Deferred** and **Blockers**. Explain proposed changes, when to revisit deferred
   items and what would resolve each blocker.

Wait for explicit user approval of the report and resolve blocking issues before coding. Keep review
history out of Markdown. Save approved changes and open decisions in their authoritative documents.

### Milestone skill workflow

Before each subsequent milestone, read the relevant plan, review and install newly required skills,
and recheck applicable decisions against current guidance and the actual codebase. Proceed under the
approved plan without another routine approval. Report blockers and obtain approval before material
changes. Update documentation and verify results against acceptance criteria.

| Stage         | Skills and guidance to evaluate                                                        |
| ------------- | -------------------------------------------------------------------------------------- |
| Before coding | Security review, threat modeling and agent instructions                                |
| M0.1–M0.2     | TypeScript project setup, strictness, configuration and debugging                      |
| M0.3          | React, Next.js, Astryx, frontend design and accessibility                              |
| M0.4          | Fastify, Node.js and API security                                                      |
| M0.5          | PostgreSQL and selected database tools                                                 |
| M0.6          | OpenAPI, Hey API and contract validation                                               |
| M0.7          | Playwright, testing and debugging                                                      |
| M0.8          | GitHub Actions, dependency security and workflow security                              |
| M1            | Better Auth, authentication security and [transactional email guidance](#email-skills) |
| M5            | [MCP Builder and authorization guidance](#mcp-development)                             |

### Planned skills and references

| Skill or resource                                                                                                                 | Source | Plan                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------- |
| [`frontend-app-builder`](https://github.com/openai/plugins/blob/main/plugins/build-web-apps/skills/frontend-app-builder/SKILL.md) | OpenAI | Primary visual design skill from M0.3 for new screens, substantial layout changes and approved redesigns |
| `vercel-react-best-practices`                                                                                                     | Vercel | Adopt                                                                                                    |
| `vercel-composition-patterns`                                                                                                     | Vercel | Adopt                                                                                                    |
| `web-design-guidelines`                                                                                                           | Vercel | Adopt                                                                                                    |
| Next.js bundled documentation                                                                                                     | Vercel | Use natively                                                                                             |
| Astryx CLI and agent guidance                                                                                                     | Meta   | Use natively                                                                                             |

Defer `frontend-app-builder` until its free license, individual installation, security and
compatibility with the image generation policy are verified. Use the reviewed Vercel skills and
browser checks for frontend reviews.

Keep Next.js, Astryx components and tokens, [plain CSS](07-ui-ux.md#styles) and
[Astryx and Lucide icons](07-ui-ux.md#icons). Require approval for redesigns and additional UI
libraries. Keep image generation off by default. Verify responsive layouts with Playwright and
browser screenshots, and test
[WCAG 2.2 AA accessibility](07-ui-ux.md#interaction-and-accessibility).

| Skill                      | Source         | Decision    |
| -------------------------- | -------------- | ----------- |
| `fastify-best-practices`   | Matteo Collina | Adopt       |
| `node`                     | Matteo Collina | Adopt       |
| `typescript-project-setup` | Microsoft      | Adopt       |
| `typescript-strict`        | Microsoft      | Adopt       |
| `typescript-update`        | Microsoft      | When needed |

### Astryx workflow

Follow [Working with AI](https://astryx.atmeta.com/docs/working-with-ai) using the installed CLI
from `apps/web`.

1. Before designing a new page or a significant UI change, review the
   [template gallery](https://astryx.atmeta.com/templates) and
   [milestone examples](07-ui-ux.md#astryx-template-references). Run
   `pnpm exec astryx build "<idea>"`. Search installed pages and smaller examples with
   `pnpm exec astryx template --list --type page` and
   `pnpm exec astryx template --list --type block`. Inspect candidates without writing files using
   `pnpm exec astryx template <name>`.
2. Show the user clickable previews of relevant options. Recommend which parts to combine and
   explain the trade-offs. Agree on the design before implementation. If no page fits, propose a
   layout using individual components and blocks.
3. Adapt the selected parts to Taskimum’s architecture, accessibility requirements and approved
   dependencies. Check imports against the [dependency policy](decisions.md#dependency-selection).
   Preserve existing functionality and improve existing pages in place. Read
   `pnpm exec astryx component <Name>` before using a component. Run `pnpm exec astryx docs layout`
   before layout changes and `pnpm exec astryx docs theme` before theme changes. Prefer Astryx
   components, props and tokens. Use [plain CSS](07-ui-ux.md#styles) for application-specific
   details and accessibility needs.
4. After building, run `pnpm exec astryx doctor --built .` locally. Target the project directory
   because `.next` alone skips source inspection. Keep Doctor out of CI. Use `pnpm typecheck` for
   component props because Doctor cannot inspect them with TypeScript 7.
5. Resolve failures and review every finding, including those omitted from the warning summary.
   Replace unnecessary custom UI with Astryx components and tokens. Warnings may remain for
   branding, decorative art, accessibility or framework requirements. Summarize the reasons in the
   implementation PR.

After an Astryx upgrade, preview `pnpm exec astryx upgrade --from <previous-version>`, then run
`pnpm exec astryx upgrade --from <previous-version> --apply`. Review the diff and rerun the preview
to confirm the guidance is current. Leave generated sections in `apps/web/AGENTS.md` to their
generators.

### Security skills

Use local security reviews, dependency audits, browser checks and
[CI security checks](10-development-workflow.md#ci-security). Do not enable or use
[Codex Security Cloud](https://help.openai.com/en/articles/20001107-codex-security) for Taskimum.
Its managed scans use token-based billing.

Use `security-best-practices` alongside Codex Security. It is the sole approved exception for skills
distributed only through the [deprecated OpenAI skills catalog](https://github.com/openai/skills).
The free-only and security review requirements still apply.

Use the Codex Security skills below only when they run locally at no additional cost. Install an
additional free skill only for a gap in coverage after reviewing its source, maintenance,
permissions and content. Before coding, review all decisions and model threats to authentication,
authorization, database isolation and MCP access. Report findings and obtain approval before
material changes.

| Resource                                                                                                               | Initial approach                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI [`security-best-practices`](https://github.com/openai/skills/tree/main/skills/.curated/security-best-practices) | At M0.1, review and pin the exact bundle before project-local installation. Use it for secure coding guidance before and during relevant work, especially React and Next.js. Verify recommendations against current official documentation. Flag outdated or conflicting advice before applying it. |
| [Codex Security](https://github.com/openai/plugins/tree/main/plugins/codex-security/skills)                            | Use `check-skills` before skill installation or updates. Use `define-security-policy` for project requirements and `threat-model` before coding and major architecture changes.                                                                                                                     |
| [Security reviews](08-security.md#security-verification)                                                               | Use `propose-security-hardening` for improvements. Review changes and milestones locally. Apply `security-diff-scan`, `security-scan` and pre-release `deep-security-scan` only if they meet the local, no-cost rule. Validate AI findings independently.                                           |
| `better-auth-best-practices`                                                                                           | M1, after [security clearance](deferred-decisions.md#open-planning-questions). Review authentication configuration, Drizzle integration and sessions.                                                                                                                                               |
| `better-auth-security-best-practices`                                                                                  | M1, after the same clearance. Review sign-in, secrets and session protection.                                                                                                                                                                                                                       |

### Email skills

At M1, after security clearance, use only
[`email-best-practices`](https://github.com/resend/email-best-practices) from Resend for sign-in
codes, accessibility, deliverability and reliable sending. Follow the
[provider-independent SMTP configuration](04-configuration.md#email-configuration).

### Additional guidance

Drizzle Kit `0.31.11` does not ship the
[official Drizzle skill](https://orm.drizzle.team/docs/drizzle-kit-skills). Use official
documentation. On upgrades, verify that stable Kit ships `drizzle` and that it meets the
[skill lockfile requirements](#skill-lockfile).

Use Supabase PostgreSQL guidance selectively for native PostgreSQL, with Neon and Microsoft as
supplementary references. Use official Drizzle, Postgres.js, Fastify, Zod, OpenAPI, Hey API, Biome
and pnpm documentation.

### Agent instructions, handoffs and code review

| Stage | Skill and source                                                                                                                     | When to use                                                                                                                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0.1  | Matt Pocock’s [`writing-for-agents`](https://github.com/mattpocock/skills/blob/main/skills/productivity/writing-for-agents/SKILL.md) | Maintain concise `AGENTS.md` and `docs/development/skills.md` instructions. Link to authoritative specifications instead of repeating them.                                                                   |
| M0.1  | Matt Pocock’s [`handoff`](https://github.com/mattpocock/skills/blob/main/skills/productivity/handoff/SKILL.md)                       | Only on explicit request, save a redacted handoff in the OS temporary directory outside the repository. Reference existing plans, omit secrets and personal details, and recheck current state when resuming. |
| M0.2  | [`ponytail-review`](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)                            | Review substantial changes and their impact on related code before completing each sub-milestone.                                                                                                             |
| M0.9  | [`ponytail-audit`](https://github.com/DietrichGebert/ponytail/blob/main/skills/ponytail-audit/SKILL.md)                              | At major milestone reviews, rank issues across the repository or relevant packages, accounting for Taskimum’s expected scale.                                                                                 |

Install only the two individual Ponytail skills after security and lockfile verification. Keep
reviews read-only, with no automatic hooks or session recording. Explain findings in plain English
and verify them before acting.

### Testing, debugging and infrastructure

Install each skill at the indicated stage after security review and
[lockfile verification](#skill-lockfile).

| Stage                                 | Skill and source                                                                                                                    | When to use                                                                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M0.2                                  | Matt Pocock’s [`diagnosing-bugs`](https://github.com/mattpocock/skills/blob/main/docs/engineering/diagnosing-bugs.md)               | Reproduce nontrivial bugs and performance regressions, isolate the cause, add a regression test and remove temporary diagnostics.                                                          |
| M0.7                                  | Microsoft’s [`playwright-cli`](https://github.com/microsoft/playwright-cli)                                                         | Inspect browser workflows interactively and debug failures with disposable test data. Keep Playwright Test as the [sole automated test runner](09-testing.md#test-runner-and-methodology). |
| M0.8                                  | GitHub’s [`github-actions-hardening`](https://github.com/github/awesome-copilot/blob/main/skills/github-actions-hardening/SKILL.md) | Review workflow changes for unsafe triggers, untrusted inputs, excessive permissions, secret exposure and third-party action risks.                                                        |
| Docker Compose hosting implementation | Docker’s [`docker-compose-patterns`](https://github.com/docker/skills/blob/main/skills/docker-compose-patterns/SKILL.md)            | Review service dependencies, health checks, networking and persistent storage when creating or changing Compose configurations.                                                            |

### MCP development

At M5, review
[Anthropic’s `mcp-builder`](https://github.com/anthropics/skills/blob/main/skills/mcp-builder/SKILL.md)
for security before installing it individually in the project and recording it in the
[skill lockfile](#skill-lockfile). Use it to design and test tool descriptions, input validation,
error handling and pagination within the existing Fastify and TypeScript architecture. The skill
grants no data access or permission to run tools automatically.

Before M5, resolve the [authorization integration](deferred-decisions.md#open-planning-questions).
Consult the [TypeScript MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk),
[MCP authorization specification](https://modelcontextprotocol.io/specification/latest/basic/authorization),
[Better Auth MCP](https://better-auth.com/docs/plugins/mcp) and
[Better Auth OAuth Provider](https://better-auth.com/docs/plugins/oauth-provider). Verify explicit
project permissions and immediate revocation.

## Runtime MCP integration

In the MVP, keep each connection's project list and permissions fixed. To change either, revoke the
connection and reconnect with a fresh authorization. Grant the new connection only the access
explicitly approved during reconnection.

Development skills do not grant runtime MCP access. Keep runtime tools within the listed scope.
Prohibit permanent deletion through MCP. Review any expansion to ideas, milestones or documents
separately.

At M5, install `@modelcontextprotocol/server` and `@modelcontextprotocol/fastify`. Add
`@modelcontextprotocol/node` only if the HTTP transport requires it. Omit
`@modelcontextprotocol/client` initially.

Use Streamable HTTP and OAuth 2.1 through Better Auth. Validate inputs with Zod and reuse REST
business services. MCP tools must never access the database directly.

Name each connection, authorize projects explicitly, record creation and reliable last-use
information and allow revocation. Default to read-only. Require an explicit grant for writes.
Attribute actions to the connection. On revocation, immediately withdraw all connection access and
remove its authentication credentials. Retain only a minimal inactive record for historical
attribution of [comments](03-architecture.md#comment-authorship) and
[task activity](03-architecture.md#activity-authorship). No unrestricted access, arbitrary SQL or
command execution.

| Entity       | Read                                      | Write                                           |
| ------------ | ----------------------------------------- | ----------------------------------------------- |
| Projects     | `list_projects`, `get_project`            | None                                            |
| Tasks        | `list_tasks`, `get_task`, `list_subtasks` | `create_task`, `update_task`, `set_task_status` |
| Comments     | `list_comments`                           | `create_comment`, `update_comment`              |
| Labels       | `list_labels`                             | `create_label`                                  |
| Repositories | `list_repositories`                       | None                                            |
| Activity     | `list_task_activity`                      | None                                            |

Allow permitted task property and association changes through `update_task`. Apply
[comment permissions](08-security.md#comment-permissions) and the
[expected version check](03-architecture.md#task-comment-storage) to `update_comment`. Report
conflicts without overwriting newer content.
