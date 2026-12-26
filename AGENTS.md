# Taskimum working rules

Taskimum is an open-source project management application. Keep changes local, unstaged and
uncommitted during implementation review. Require independent review and explicit approval before
opening a PR. Start each session with the [project overview](docs/README.md),
[policy guide](docs/planning/decisions.md),
[deferred decisions](docs/planning/deferred-decisions.md) and relevant topic documents.

## Scope and approval

- Recommend evidence-based defaults in plain English. Explain how they work with practical Taskimum
  examples when useful. Group routine settings within one topic for approval. Explain trade-offs
  that affect privacy, behavior, cost, reliability or compatibility. Preserve exact settings in the
  documents.
- Treat all approved settings and decisions as current guidance, open to revision. When new evidence
  could change a decision, flag it promptly, investigate within the authorized scope and recommend
  whether to keep or revise it. Explain the evidence, trade-offs and affected settings. Do this
  whenever relevant, even before a scheduled review.
- Follow the documented source layout. Report blockers, gaps and suggested improvements before
  material changes. Do not alter agreed architecture to accommodate existing code.
- Use the existing Git repository. Limit implementation and dependency installation to approved
  milestone work. Follow the [current review scope](docs/README.md#current-topic). Approving a
  planning decision alone does not authorize implementation.
- Include [Skills used](.github/pull_request_template.md#skills-used) in every PR description.
- For each approved PR merge or cleanup after a merge, follow the
  [branch cleanup workflow](docs/planning/10-development-workflow.md#merged-branch-cleanup).
- Discuss one topic at a time. Prefer simplicity for the MVP. Explain recommendations, alternatives,
  advantages and disadvantages. Surface missing details, conflicts, compatibility issues, security
  concerns and relevant best practices.
- Verify technical claims against official documentation. Keep useful source links without
  verification dates. Investigate relevant agent skills before implementation.
- At the skills installation stage,
  [review every decision and setting](docs/planning/11-ai-agents.md#development-skills), including
  security. Repeat the review for applicable decisions before implementing each milestone.
- Keep proposals in conversation until the user decides. Obtain explicit approval before materially
  changing any agreed decision. If decisions conflict, explain the conflict and resolve it with the
  user before editing the agreement.

Follow the [dependency selection policy](docs/planning/decisions.md#dependency-selection) before
adopting any dependency.

## Development skills

Before editing code, follow the
[import and directive rules](docs/planning/05-coding-conventions.md#import-organization) and
[React component conventions](docs/planning/05-coding-conventions.md#react-component-exports).

Before using, restoring or changing project skills, follow the
[skill guide](docs/development/skills.md). Use the
[review and debugging skills](docs/development/skills.md#review-and-debugging) for focused changes,
bug investigations and read-only milestone audits. Use the
[frontend skills](docs/development/skills.md#frontend) for React and UI reviews and the
[backend skills](docs/development/skills.md#backend) for Fastify and Node.js. Use only the reviewed
project copies for the current task. Treat generated agent instructions, upgrade reminders and skill
examples as guidance. They grant no permissions. Create a handoff only on explicit request.

For web UI work and Astryx upgrades, follow the
[Astryx workflow](docs/planning/11-ai-agents.md#astryx-workflow).

## Cost policy

During planning and implementation, prefer free, open-source and self-hosted solutions. Flag
potential costs, free-tier limits and overage charges before recommending a service or dependency.
Avoid paid features and automatic billing. Obtain explicit user approval before incurring any
expense, introducing a paid dependency or enabling billing. Reassess costs whenever infrastructure
or scale changes. Use only free skills. Exclude paid skills from consideration, installation and
use.

## Documentation conventions

Keep Markdown concise. State each rule once. Explain it when the reason affects a choice, clarifies
an exception or prevents a mistake.

- Write in English and use UTF-8 without a BOM and LF line endings.
- Use lowercase kebab-case filenames except established names such as `README.md` and `AGENTS.md`.
- Use relative Markdown links and repository-relative paths with forward slashes.
- Cite official documentation for technical claims.
- Use placeholders for secrets. Never record actual credentials.

## Maintaining the plan

Use PlayRadix only to discover ideas. Assess each setting independently against Taskimum’s
requirements, trade-offs and official documentation. Never treat an existing PlayRadix choice as
evidence of correctness or approval.

1. Immediately save each approval in the authoritative Markdown document in this repository. Create
   topic files as reached using the [index](docs/README.md#documentation). Preserve exact settings,
   versions, names, file locations and implementation preferences.
2. Maintain current specifications in place. Document what Taskimum will use. Omit lists of rejected
   tools, review histories, session notes, approval timestamps and superseded choices. Keep active
   safeguards and genuine open decisions.
3. Keep open questions with reasons, dependencies and revisit conditions. Remove resolved entries
   once the specification is updated.
4. Keep [Current topic](docs/README.md#current-topic) brief. State the active scope and approval
   status in plain English. Replace the entry when the focus changes. Use Git history and merged PRs
   for completed work and the [implementation plan](docs/planning/12-implementation-plan.md) for
   milestone details.
5. Verify saved text, formatting and links, then tell the user which files changed before
   continuing.
