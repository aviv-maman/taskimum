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
security review, installation, verification, when to use or skip the skill and how to handle missing
or conflicting guidance.

### Milestone skill workflow

Before each milestone, review the [current scope](../README.md#current-topic), environment,
dependencies and applicable decisions against official guidance and the codebase. Verify newly
required skills under the [development skills rules](#development-skills). Review
[security and threats](#security-skills) before coding. Report blockers and obtain approval for
material changes. Proceed within the authorized scope and verify the acceptance criteria.

Use the [project skill guide](../development/skills.md) for TypeScript, frontend, backend, security,
review and debugging. Check database tools, generated contracts, tests and CI when relevant. Include
[transactional email](#email-skills) in authentication reviews and
[MCP authorization](#mcp-development) at M5.

### Planned skills and references

Use the [reviewed frontend skills](../development/skills.md#frontend), bundled Next.js
documentation, the Astryx CLI and browser checks. Defer
[`frontend-app-builder`](https://github.com/openai/plugins/blob/main/plugins/build-web-apps/skills/frontend-app-builder/SKILL.md)
for new screens and approved redesigns until its free license, individual installation, security and
compatibility with the image generation policy are verified.

Keep Next.js, Astryx components and tokens, [plain CSS](07-ui-ux.md#styles) and
[Astryx and Lucide icons](07-ui-ux.md#icons). Require approval for redesigns and additional UI
libraries. Keep image generation off by default. Verify responsive layouts with Playwright and
browser screenshots, and test
[WCAG 2.2 AA accessibility](07-ui-ux.md#interaction-and-accessibility).

Evaluate Microsoft's `typescript-update` when needed.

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
4. From the repository root, run `pnpm check`, `pnpm build` and `pnpm check:astryx` in order. Keep
   the last command local and explicit, outside CI, Git hooks and `pnpm check`. Keep the TypeScript
   checks for component props because Doctor cannot inspect them with TypeScript 7.
5. Resolve failures and review every finding, including those omitted from the warning summary.
   Report new findings promptly. Target zero failures and zero findings. Prefer Astryx components,
   conventions and tokens. Never suppress findings or add wrappers solely to satisfy Doctor.
   Investigate any unavoidable finding with the maintainer and obtain explicit approval for each
   exception before proceeding.

`scripts/check-astryx.mts` requires a production build and runs `astryx doctor --built . --json`
from `apps/web`. Targeting `.next` alone skips source inspection. Reject malformed reports,
warnings, failures and incomplete inspection. Require explicit passes for `built-astryx-usage`,
`built-astryx-styles` and `built-astryx-purity` without pinning check or file counts.

Check [the approved global imports](07-ui-ux.md#styles) and application source separately. Exclude
generated and third-party code. Report extra stylesheets, custom CSS, inline styles and unauthorized
styling properties with file paths and line numbers. When changing the check, run
`node scripts/check-astryx-fixtures.mts` to test rejected styling and incomplete reports.
Accessibility and security take priority. Obtain explicit approval for any necessary exception
before changing the check.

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

| Resource                                                                                                               | Guidance                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OpenAI [`security-best-practices`](https://github.com/openai/skills/tree/main/skills/.curated/security-best-practices) | Review and pin the exact bundle before project-local installation. Use it for secure coding guidance before and during relevant work, especially React and Next.js. Verify recommendations against current official documentation. Flag outdated or conflicting advice before applying it. |
| [Codex Security](https://github.com/openai/plugins/tree/main/plugins/codex-security/skills)                            | Use `check-skills` before skill installation or updates. Use `define-security-policy` for project requirements and `threat-model` before coding and major architecture changes.                                                                                                            |
| [Security reviews](08-security.md#security-verification)                                                               | Use `propose-security-hardening` for improvements. Review changes and milestones locally. Apply `security-diff-scan`, `security-scan` and pre-release `deep-security-scan` only if they meet the local, no-cost rule. Validate AI findings independently.                                  |

### Email skills

Use the [reviewed project skills](../development/skills.md), official SMTP documentation and
controlled local tests for authentication email. Defer Resend's
[`email-best-practices`](https://github.com/resend/email-best-practices). Its retry, logging and
external testing guidance conflicts with Taskimum's delivery and privacy rules. Reconsider if
templates, accessibility requirements or production deliverability become substantially more
complex. Review the exact bundle before adoption, independently of
[SMTP provider selection](04-configuration.md#email-configuration).

### Additional guidance

Drizzle Kit `0.31.11` does not ship the
[official Drizzle skill](https://orm.drizzle.team/docs/drizzle-kit-skills). Use official
documentation. On upgrades, verify that stable Kit ships `drizzle` and that it meets the
[skill lockfile requirements](#skill-lockfile).

Use Supabase PostgreSQL guidance selectively for native PostgreSQL, with Neon and Microsoft as
supplementary references. Use official Drizzle, Postgres.js, Fastify, Zod, OpenAPI, Hey API, Biome
and pnpm documentation.

### Agent instructions, handoffs and code review

Follow the [core skill guidance](../development/skills.md#core-skills) for agent instructions and
explicitly requested handoffs. Recheck the current state when resuming work. Use the two
[Ponytail skills](../development/skills.md#review-and-debugging) individually after security and
lockfile verification. Keep reviews read-only, with no automatic hooks or session recording. Explain
findings in plain English and verify them before acting.

### Testing, debugging and infrastructure

Require security review and [lockfile verification](#skill-lockfile) before installation.

- Use [`diagnosing-bugs`](../development/skills.md#review-and-debugging) for difficult failures.
- Use Microsoft's [`playwright-cli`](https://github.com/microsoft/playwright-cli) for interactive
  browser debugging with disposable data. Keep Playwright Test as the
  [sole automated test runner](09-testing.md#test-runner-and-methodology).
- Use GitHub's
  [`github-actions-hardening`](https://github.com/github/awesome-copilot/blob/main/skills/github-actions-hardening/SKILL.md)
  for workflow changes involving triggers, untrusted inputs, permissions, secrets and third-party
  actions.
- At Docker Compose hosting implementation, use Docker's
  [`docker-compose-patterns`](https://github.com/docker/skills/blob/main/skills/docker-compose-patterns/SKILL.md)
  to review service dependencies, health checks, networking and isolation.

### MCP development

At M5, review
[Anthropic’s `mcp-builder`](https://github.com/anthropics/skills/blob/main/skills/mcp-builder/SKILL.md)
for security before installing it individually in the project and recording it in the
[skill lockfile](#skill-lockfile). Use it to design and test tool descriptions, input validation,
error handling and pagination within the existing Fastify and TypeScript architecture. The skill
grants no data access or permission to run tools automatically.

Before M5, resolve the [authorization integration](deferred-decisions.md#open-planning-questions).
Consult the [TypeScript MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk) and
[MCP authorization specification](https://modelcontextprotocol.io/specification/latest/basic/authorization).
Verify explicit project permissions and immediate revocation.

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

Use Streamable HTTP and OAuth 2.1. Validate inputs with Zod and reuse REST business services. MCP
tools must never access the database directly.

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
