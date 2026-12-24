# Coding conventions

| Topic                                 | Convention                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------- |
| File names                            | `kebab-case`                                                                |
| Variables and functions               | `camelCase`                                                                 |
| React components and TypeScript types | `PascalCase`                                                                |
| Exports                               | Prefer named exports, except framework requirements                         |
| Imports                               | Prefer relative imports where appropriate                                   |
| Extensions                            | Extensionless where supported, explicit `.ts` where native Node requires it |
| Functions vs. classes                 | Prefer functions and allow classes when useful                              |
| Formatting and linting                | Biome                                                                       |
| TypeScript                            | Strict mode                                                                 |
| Comments                              | Explain non-obvious reasoning, not obvious code                             |
| Dependencies                          | Prefer native capabilities before introducing packages                      |

## Imports

| Import scenario                | Preferred approach       |
| ------------------------------ | ------------------------ |
| Frontend, nearby files         | Relative, extensionless  |
| Frontend, deeply nested paths  | `@/` alias when useful   |
| Backend, same feature          | Relative, explicit `.ts` |
| Backend, another feature       | Native `#modules/` alias |
| Backend, shared infrastructure | Relative or native alias |
| Across workspace packages      | Package name             |

Verify native aliases during Foundation. Fall back to relative imports with explicit backend
extensions if needed. Use package exports for public interfaces. Prevent cross-app imports, access
to module internals, cycles and undeclared dependencies.

## Biome

Root `biome.json` for formatting, linting and import organization. Prove prohibited imports fail in
CI before considering dependency-cruiser. Verify the
[architecture lint rules](#architecture-lint-rules) against the selected release.

### Defaults and exceptions

- Use the recommended lint rules and keep nursery rules disabled unless individually approved.
  Retain Biome defaults for unspecified settings, including the 1 MiB file size limit.
- Include global CSS. Keep generated files excluded. No CSS Modules overrides.
- Require a concrete need for Playwright exceptions and custom GritQL plugins.

### Formatter

| Scope                     | Settings                                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Global                    | 2 spaces per indent, line width 100, LF line endings                                                                                     |
| JavaScript and TypeScript | Double quotes, always use semicolons, trailing commas everywhere supported, always parenthesize arrow parameters, enable bracket spacing |
| JSX                       | Double quotes, closing bracket on its own line for multiline opening tags                                                                |
| CSS                       | Double quotes                                                                                                                            |
| JSON                      | 2 spaces per indent, no trailing commas                                                                                                  |

[Biome formatter](https://biomejs.dev/formatter/) and
[configuration reference](https://biomejs.dev/reference/configuration/).

### Biome file scope

Keep `files.ignoreUnknown: false` in root `biome.json` to keep diagnostics for unrecognized file
types visible.
[Biome configuration reference](https://biomejs.dev/reference/configuration/#filesignoreunknown).

Exclusions take precedence over general file categories.

| Biome checks                | Files                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Include                     | Application source, tests, configuration, CSS, JSON, JSONC, translations and handwritten database migrations |
| Exclude generated contracts | Hey API output under `apps/web/src/lib/api/generated/` and `apps/api/openapi.json`                           |
| Exclude other artifacts     | Dependencies, build output, caches, test reports, coverage output and downloaded third-party skills          |

Keep generated TypeScript in type checking. Regenerate contracts and check for drift in CI.
Inclusion in Biome checks does not authorize sorting order-sensitive data.

### Import organization

Use one continuous import block with **no blank lines between imports**, including category
boundaries. Order sortable imports by category, then use natural order within each category and for
named imports.

1. Node.js built-ins (`node:fs`)
2. External dependencies (`react`, `fastify`)
3. Workspace packages (`@taskimum/*`) where permitted
4. Internal aliases (`@/`, `#modules/`)
5. Relative paths (`./`, `../`)

Use inline `type` for mixed imports and `import type` for type-only statements. Preserve side-effect
import order, including CSS.

```tsx
import { type ReactNode, useState } from "react";
import { Button } from "@/components/button";
import type { Task } from "@/features/tasks";
import { TaskCard } from "./task-card";
import { TaskList } from "./task-list";
import "./task-board.css";
```

### Type-only imports and exports

Set both Biome style rules to `error`.

- [useImportType](https://biomejs.dev/linter/rules/use-import-type/) — use inline `type` in mixed
  imports and a dedicated `import type` when importing only types, as in the
  [import example](#import-organization).
- [useExportType](https://biomejs.dev/linter/rules/use-export-type/) — use explicit `export type`
  for type-only exports, for example `export type { Task } from "./task";`.

### Sorting actions

On explicit save enable only `organizeImports`, `useSortedPackageJson` and `useSortedKeys` in the
scopes below. Keep all other sorting manual pending
[DEF-014](deferred-decisions.md#deferred-decisions).

| Action                                                                                        | Scope and behavior                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [useSortedProperties](https://biomejs.dev/assist/actions/use-sorted-properties/)              | Group CSS declarations by purpose. Verify fallbacks, shorthand overrides and rendering before automatic edits.                                                                                           |
| [useSortedInterfaceMembers](https://biomejs.dev/assist/actions/use-sorted-interface-members/) | Keep manual. Biome 2.6.12 can join two members when the final semicolon is absent.                                                                                                                       |
| [useSortedAttributes](https://biomejs.dev/assist/actions/use-sorted-attributes/)              | Sort JSX and TSX attributes naturally between spreads. Moving a prop across a spread can change which value wins. Verify precedence and expression order.                                                |
| [useSortedKeys](https://biomejs.dev/assist/actions/use-sorted-keys/javascript/)               | Sort [JSON](https://biomejs.dev/assist/actions/use-sorted-keys/json/) keys naturally (`item2` before `item10`) only in `apps/web/src/messages/*.json`. Leave other JSON and TypeScript objects unsorted. |
| [useSortedPackageJson](https://biomejs.dev/assist/actions/use-sorted-package-json/)           | Apply package-specific ordering to `package.json`. Exclude it from generic key sorting.                                                                                                                  |
| [organizeImports](https://biomejs.dev/assist/actions/organize-imports/javascript/)            | Follow the [import order](#import-organization).                                                                                                                                                         |

Use arrays for meaningful sequences such as task statuses. Document exceptions and leave uncertain
cases unsorted until reviewed.

### Import boundaries

Apply the following boundaries regardless of how the import is written.

- Keep web and API application sources independent in both directions. If shared packages are
  introduced, they may not import application code.
- In the web app, features may not import from `app/`. Shared components and infrastructure may not
  depend on features. Access other features through explicit public exports. Keep server-only
  dependencies out of client code.
- In the API, call another module through its public interface. Do not import its internal
  repository. Prefer explicit exports over wildcard re-exports.
- During Foundation, test allowed and forbidden imports using package names, nested paths, relative
  traversal, aliases and re-exports. Check cycles and undeclared dependencies. Verify that aliases
  work with both the runtime and the checks.

### Markdown formatting

Enable `markdown.formatter.enabled: true` in the root `biome.json`. Use Biome to format maintained
Markdown files. Set Markdown formatter options `proseWrap: "always"`, `lineWidth: 100` and
`formatEmbeds: true` for supported embedded languages. Set `markdown.linter.enabled: false` and use
[markdownlint](10-development-workflow.md#markdown-linting) for diagnostics.

### React component exports

Set `lint/style/useComponentExportOnlyModules` to `error` for React frontend code in `apps/web/`
only. Keep exported utility functions in separate files. Allow documented Next.js framework exports
through `allowExportNames`. Verify the list against the selected Next.js version before
implementation (DEF-016).

[Biome rule reference](https://biomejs.dev/linter/rules/use-component-export-only-modules/).

### Biome lint domains

Set `linter.domains.next`, `linter.domains.react` and `linter.domains.playwright` to `"recommended"`
in root `biome.json`. Preserve explicitly approved severities. Verify coverage across workspace
packages during Foundation. Review the [Drizzle domain](https://biomejs.dev/linter/domains/#drizzle)
and migration metadata handling at M0.5.

[Biome domains reference](https://biomejs.dev/linter/domains/).

### Architecture lint rules

Example scope for root `overrides` — `includes: ["apps/web/**"]` restricting `@taskimum/api` and
`@taskimum/api/**`.

Investigate false positives and obtain approval before changing enforcement.

| Rule                                                                                                 | Purpose                                            | Severity |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------- |
| [style/noRestrictedImports](https://biomejs.dev/linter/rules/no-restricted-imports/)                 | Restrict import patterns by application            | `error`  |
| [suspicious/noImportCycles](https://biomejs.dev/linter/rules/no-import-cycles/)                      | Catch cycles                                       | `error`  |
| [correctness/noUndeclaredDependencies](https://biomejs.dev/linter/rules/no-undeclared-dependencies/) | Require declared dependencies                      | `error`  |
| [correctness/noPrivateImports](https://biomejs.dev/linter/rules/no-private-imports/)                 | Enforce export visibility such as JSDoc `@private` | `error`  |
| [correctness/noUnresolvedImports](https://biomejs.dev/linter/rules/no-unresolved-imports/)           | Find unresolved imports                            | `error`  |

Use JSDoc `@private` selectively for module-internal exports and `@package` for exports restricted
to the package. `@public` is optional.

Allow dynamic imports with literal paths within approved boundaries. Prohibit computed paths that
cross workspace package boundaries. Start with Biome alone and verify enforcement in CI before
considering additional tooling. Review computed import paths and direct re-exports of `@private`
symbols manually. Biome 2.6.12 can miss both.

### Accessibility linting

Set all recommended Biome `a11y` rules to `error`. Evaluate non-recommended rules individually.
Exceptions require documented technical justification. Follow the
[manual accessibility testing requirements](09-testing.md#accessibility) as well.

[Biome rule index](https://biomejs.dev/linter/rules/). Verify the recommended set against the
selected version during Foundation.

### Code quality

Set these rules to `error`.

| Rule                                                                                                                                                                        | Guidance                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [useHookAtTopLevel](https://biomejs.dev/linter/rules/use-hook-at-top-level/) and [useExhaustiveDependencies](https://biomejs.dev/linter/rules/use-exhaustive-dependencies/) | Check Hook placement and dependencies. Document exceptions and preserve React’s rules.                                                             |
| [noDebugger](https://biomejs.dev/linter/rules/no-debugger/)                                                                                                                 | Prefer IDE breakpoints. Remove all temporary debugger statements before committing, including in tests.                                            |
| [noNonNullAssertion](https://biomejs.dev/linter/rules/no-non-null-assertion/)                                                                                               | Check required values explicitly. Use optional chaining when absence is valid. For a targeted suppression, explain why the value cannot be absent. |
| [noUnusedImports](https://biomejs.dev/linter/rules/no-unused-imports/) and [noUnusedVariables](https://biomejs.dev/linter/rules/no-unused-variables/)                       | Remove unused imports and locals.                                                                                                                  |
| [noUnusedFunctionParameters](https://biomejs.dev/linter/rules/no-unused-function-parameters/)                                                                               | Prefix required but unused parameters with `_`, e.g. `_request`. Biome also ignores prefixed locals, so reserve this exception for parameters.     |

### Console logging

Set `lint/suspicious/noConsole` to `error` with application-specific overrides.

- `apps/web/` — Allow only `console.warn` and `console.error` for meaningful warnings and unexpected
  errors. Reject `console.log`, `console.debug` and `console.info`.
- `apps/api/` — Reject all console calls. Use Fastify’s structured Pino logger.
- Remove temporary local debugging before committing. Never log credentials, tokens or sensitive
  personal information.

[Biome noConsole reference](https://biomejs.dev/linter/rules/no-console/).

### Explicit any

Set `lint/suspicious/noExplicitAny` to `error` across maintained frontend, backend, tests and
migrations. Use `unknown` and validate untrusted data.

Exceptions require justification and approval.

[Biome noExplicitAny](https://biomejs.dev/linter/rules/no-explicit-any/javascript/).

### Database migrations

When generating migrations for
[testing or release preparation](10-development-workflow.md#database-workflow), use
`apps/api/src/db/migrations/` using the native Drizzle Kit layout and prefix. Always supply a
descriptive lowercase kebab-case name with `--name`, for example `--name=add-task-priority`. Do not
use random names.

Never edit or rename an applied migration. Do not squash migrations automatically. In CI, run the
full sequence against an empty PostgreSQL database.

Provide a rollback when it can safely reverse the change. Avoid rollbacks that discard data. See the
[production migration policy](10-development-workflow.md#production-migrations).

### Frontend naming

Use kebab-case for files and folders, including CSS. Name hooks in camelCase starting with `use`.
Examples include `useTaskSelection`, `createTaskAction`, `getProjectTasks`, `task-details.tsx` and
colocated `task-details.test.tsx`. Preserve framework-required names.

## Playwright

Use descriptive English test names. Avoid automatically numbered filenames. Follow the
[test locations](03-architecture.md#file-locations) and extract shared helpers only when tests reuse
them.

| Test type              | Filename example        |
| ---------------------- | ----------------------- |
| Unit                   | `task-status.test.ts`   |
| React component        | `task-details.test.tsx` |
| API integration        | `create-task.test.ts`   |
| Browser E2E            | `create-task.spec.ts`   |
| Shared API fixture     | `task.fixture.ts`       |
| Shared browser fixture | `auth.fixture.ts`       |

Prefer [user-facing locators](https://playwright.dev/docs/locators). Use `getByRole()` first,
`getByLabel()` for form fields and `getByText()` for visible text. Fall back to `getByTestId()` with
kebab-case `data-testid` values. Avoid CSS and XPath selectors where possible.

Keep each test independent. Prefer
[auto-retrying assertions](https://playwright.dev/docs/best-practices) and avoid fixed delays such
as `waitForTimeout()`. Use forced clicks only when justified.

## PostgreSQL

| Item                        | Plan                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Table names                 | Plural `snake_case`, e.g. `projects`, `tasks`                                                                                                                                                                                                                                                                                                                                                                           |
| Column names                | `snake_case`, e.g. `project_id`, `created_at`                                                                                                                                                                                                                                                                                                                                                                           |
| Original creator            | Prefer `created_by_user_id` when an entity tracks its creator. Keep ownership, comment authorship and activity actors distinct.                                                                                                                                                                                                                                                                                         |
| Primary keys                | UUIDv7 except for the fixed [application settings key](03-architecture.md#application-settings) and the composite keys for [project key reservations](03-architecture.md#project-key-reservations), [task label assignments](03-architecture.md#project-labels), [task repository assignments](03-architecture.md#project-repositories) and [idea and task associations](03-architecture.md#idea-and-task-associations) |
| Primary key column          | `id` for single-column primary keys except [`project_counters.project_id`](03-architecture.md#project-counters), which reuses the project UUID                                                                                                                                                                                                                                                                          |
| Standard index names        | `<table>_<columns>_idx`. Join column names with underscores in index order.                                                                                                                                                                                                                                                                                                                                             |
| Foreign keys                | `<entity>_id`, e.g. `workspace_id`                                                                                                                                                                                                                                                                                                                                                                                      |
| Association tables          | Descriptive names, e.g. `task_labels`                                                                                                                                                                                                                                                                                                                                                                                   |
| Timestamps                  | `TIMESTAMPTZ`                                                                                                                                                                                                                                                                                                                                                                                                           |
| Calendar dates              | `DATE`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Creation timestamp          | `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`                                                                                                                                                                                                                                                                                                                                                                         |
| Last modification timestamp | `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`                                                                                                                                                                                                                                                                                                                                                                         |
| Archive timestamp           | `archived_at`, nullable                                                                                                                                                                                                                                                                                                                                                                                                 |
| Completion timestamp        | `completed_at`, where applicable                                                                                                                                                                                                                                                                                                                                                                                        |

On applicable tables, let PostgreSQL set both timestamps on insert. Preserve `created_at`. The
backend explicitly sets
[`updated_at = now()`](https://www.postgresql.org/docs/current/functions-datetime.html) only when
stored values change. Preserve both timestamps on unchanged saves and restarts. Avoid timestamp
triggers initially.

Generate UUIDv7 in PostgreSQL with the native
[`uuidv7()`](https://www.postgresql.org/docs/current/functions-uuid.html) function. Use camelCase in
TypeScript and JSON. Keep machine values stable, such as `in_progress` and `in_review`. Translate
labels in the UI.
