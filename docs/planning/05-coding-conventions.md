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
| Comments                              | Explain non-obvious behavior. Omit milestones, dates and change history.    |
| Dependencies                          | Prefer native capabilities before introducing packages                      |

Follow the [central spelling rules](10-development-workflow.md#spell-checking) in code, comments,
tests and documentation.

## Blank lines

Leave one blank line after the last import and before each function declaration or named arrow
function, including nested functions. Skip the gap at the start of a file or block and immediately
after [file-level directives](#import-organization). Keep comments with the declaration they
describe.

Leave one blank line before a standalone `return` when another statement precedes it in the same
block. Keep a comment with its return. Skip the gap for the first statement and inline guards.

Leave one blank line before and after a standalone `useEffect` call when another statement appears
on that side in the same block. Adjacent effects share one blank line. Keep leading comments with
the effect.

## Function scope

Use the narrowest sensible scope. Extract a helper when it makes the caller easier to follow or
enables reuse. A short, single-use callback can stay beside its operation, even inside an event
handler. Keep functions that share an
[effect's lifecycle](https://react.dev/reference/react/useEffect) with the effect. Extract reusable
stateful logic into [custom hooks](https://react.dev/learn/reusing-logic-with-custom-hooks).

Review these choices and handler style in code review. Do not impose an automatic nesting limit.

## Function types

Declare return types on named functions, methods, hooks and handlers in application source and
scripts. Use `void` or `Promise<void>` for side effects. Allow contextual typing of inline
callbacks. Prefer existing domain types and schema outputs for complex results. Set
[useExplicitReturnType](https://biomejs.dev/linter/rules/use-explicit-return-type/) to `"error"`
with `allowExpressions: true`. Verify named arrows still fail without a type in the hook tests. Keep
tests and generated code outside this requirement. Run the
[source checks](../../scripts/check-conventions.mts) for spacing and React conventions.

## Imports

| Import scenario                | Preferred approach       |
| ------------------------------ | ------------------------ |
| Frontend, nearby files         | Relative, extensionless  |
| Frontend, deeply nested paths  | `@/` alias when useful   |
| Backend, same feature          | Relative, explicit `.ts` |
| Backend, another feature       | Native `#modules/` alias |
| Backend, shared infrastructure | Relative or native alias |
| Across workspace packages      | Package name             |

Verify native aliases at runtime. Fall back to relative imports with explicit backend extensions if
needed. Use package exports for public interfaces. Prevent cross-app imports, access to module
internals, cycles and undeclared dependencies.

## Biome

Use one `biome.json` at the repository root for formatting, linting and import organization. Keep
web and API differences in `overrides`. Omit `root` (defaults to `true`) and `extends`.

Prove prohibited imports fail in CI before considering dependency-cruiser. Verify the
[architecture lint rules](#architecture-lint-rules) against the selected release.

### Defaults and exceptions

- Use the recommended lint rules and keep nursery rules disabled unless individually approved.
  Retain Biome defaults for unspecified settings, including the 1 MiB file size limit.
- Include global CSS. Keep generated files excluded. No CSS Modules overrides.
- Require a concrete need for Playwright exceptions and custom GritQL plugins.

### Formatter

| Scope                     | Settings                                                                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Global                    | Set `indentStyle: "space"`, `indentWidth: 2`, `lineEnding: "lf"` and `lineWidth: 100` explicitly.                                        |
| JavaScript and TypeScript | Double quotes, always use semicolons, trailing commas everywhere supported, always parenthesize arrow parameters, enable bracket spacing |
| JSX                       | Double quotes, closing bracket on its own line for multiline opening tags                                                                |
| CSS                       | Double quotes                                                                                                                            |
| JSON                      | 2 spaces per indent, no trailing commas                                                                                                  |

[Biome formatter](https://biomejs.dev/formatter/) and
[configuration reference](https://biomejs.dev/reference/configuration/).

### Biome file scope

Set `files.ignoreUnknown: false` explicitly to keep diagnostics for unrecognized file types
available. Rely on [Git integration](10-development-workflow.md#biome-git-integration) for ignored
files, including build output, reports and downloaded skills.

Start [`files.includes`](https://biomejs.dev/reference/configuration/#filesincludes) with `**` to
check maintained source, tests, configuration, CSS, translations and handwritten migrations.

- Use `!apps/web/src/lib/api/generated` and `!apps/web/src/astryx-themes.ts` to skip formatting,
  linting and assists while letting Biome analyze imports. Astryx recognizes the
  [generated theme module](07-ui-ux.md#theme-registration) by its exact contents.
- Prevent indexing with `!!apps/api/openapi.json`, `!!skills-lock.json`, `!!pnpm-lock.yaml` and
  `!!apps/web/AGENTS.md` while these files are generator-managed.

Keep generated TypeScript in type checking. Regenerate contracts and check for drift in CI.
Inclusion in Biome checks does not authorize sorting order-sensitive data.

### Import organization

Keep file-level directives such as `"use client"` and `"use server"` together at the top of the
file. Leave no blank line after the last directive, including before a comment. Set
[`useImportsFirst`](https://biomejs.dev/linter/rules/use-imports-first/) to `error` so imports
precede other statements.

Set `sortBareImports: true` and keep `import "server-only"` first when present. Use one continuous
import block with **no blank lines between imports**. Follow these groups in order, with natural
sorting within groups and for named imports.

1. Node.js built-ins (`node:fs`)
2. React and React DOM (`react`, `react/**`, `react-dom`, `react-dom/**`)
3. Next.js (`next`, `next/**`)
4. Other external dependencies (`next-intl`, `fastify`)
5. Workspace packages (`@taskimum/*`) where permitted
6. Internal aliases (`@/`, `#modules/`)
7. Relative paths (`./`, `../`)
8. [Stylesheets](https://biomejs.dev/assist/actions/organize-imports/javascript/#place-style-imports-last)
   (`:STYLE:`) from any source

When stylesheet order matters, import a single CSS file and put its `@import` rules in the required
order, as in [globals.css](../../apps/web/src/styles/globals.css). Use inline `type` for mixed
imports and `import type` for type-only statements.

Use named imports from `react` for components, hooks and types. Avoid default and namespace React
imports. The [security page](../../apps/web/src/app/settings/security/page.tsx) uses
`import React from "react";` for `React.Suspense` while Biome 2.6.12 incorrectly flags the
[named export](https://react.dev/reference/react/Suspense) under `noUnresolvedImports`.

```tsx
"use client";
import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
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

On explicit save enable only `organizeImports`, `useSortedPackageJson`, `useSortedKeys` and
`useSortedAttributes` for sorting. Omit disabled actions from `editor.codeActionsOnSave`.

| Action                                                                                        | Scope and behavior                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [useSortedProperties](https://biomejs.dev/assist/actions/use-sorted-properties/)              | Set `useSortedProperties: "off"`. Reordering `width` and `inline-size` can change the rendered width.                                                                                                                              |
| [useSortedInterfaceMembers](https://biomejs.dev/assist/actions/use-sorted-interface-members/) | Set `useSortedInterfaceMembers: "off"`. Biome 2.6.12 can join members when a single-line interface lacks its final semicolon.                                                                                                      |
| [useSortedAttributes](https://biomejs.dev/assist/actions/use-sorted-attributes/javascript/)   | For JSX and TSX, set `level: "on"`, `sortFirst: ["key", "ref"]` and `sortOrder: "natural"`. Sort each group between spreads independently.                                                                                         |
| [useSortedKeys](https://biomejs.dev/assist/actions/use-sorted-keys/javascript/)               | For `**/*.{json,jsonc,ts,tsx,mts,cts}`, set `level: "on"`, `sortOrder: "natural"` and `groupByNesting: false`. Sort [JSON](https://biomejs.dev/assist/actions/use-sorted-keys/json/) and object keys with `item2` before `item10`. |
| [useSortedPackageJson](https://biomejs.dev/assist/actions/use-sorted-package-json/)           | Keep `useSortedPackageJson: "on"` for package manifests.                                                                                                                                                                           |
| [organizeImports](https://biomejs.dev/assist/actions/organize-imports/javascript/)            | Follow the [import order](#import-organization).                                                                                                                                                                                   |

Use a separate Biome override after the rule that enables key sorting. Set
`includes: ["**/package.json"]` and `assist.actions.source.useSortedKeys` to `"off"`. Package
manifests are the only file exception because they have their own sorting action.

Preserve behavior when sorting keys and JSX attributes.

- Use arrays for ordered data such as task statuses and CSV columns.
- Evaluate order-dependent expressions in separate statements before constructing an object or
  passing values as JSX props.
- When an object must retain its key order, put a
  [targeted suppression](https://biomejs.dev/guides/suppressions/) immediately above the
  declaration, for example `// biome-ignore assist/source/useSortedKeys: Preserve CSV column order.`

### Import boundaries

Apply the following boundaries regardless of how the import is written.

- Keep web and API application sources independent in both directions. If shared packages are
  introduced, they may not import application code.
- In the web app, features may not import from `app/`. Shared components and infrastructure may not
  depend on features. Access other features through explicit public exports. Keep server-only
  dependencies out of client code.
- In the API, call another module through its public interface. Do not import its internal
  repository. Prefer explicit exports over wildcard re-exports.
- Test allowed and forbidden imports using package names, nested paths, relative traversal, aliases
  and re-exports. Check cycles and undeclared dependencies. Verify that aliases work with both the
  runtime and the checks.

### Markdown formatting

Enable `markdown.formatter.enabled: true` in the root `biome.json`. Use Biome to format maintained
Markdown files. Set Markdown formatter options `proseWrap: "always"`, `lineWidth: 100` and
`formatEmbeds: true` for supported embedded languages. Set `markdown.linter.enabled: false` and use
[markdownlint](10-development-workflow.md#markdown-linting) for diagnostics.

### React component exports

Define components at [module scope](https://react.dev/learn/preserving-and-resetting-state) to
preserve their identity across renders. Render simple JSX directly. Extract cohesive UI with its own
behavior into a component in its own file. Keep helper components out of page modules.

Use one primary component per file. Export ordinary components as named arrow functions typed with
`FC<ComponentNameProps>`, or `FC` when there are no props. Use explicit signatures for generic
components or narrower results. Keep the
[client boundary](https://nextjs.org/docs/app/getting-started/server-and-client-components) as small
as practical.

Define a private `type ComponentNameProps = Readonly<...>` above its component. Export the type only
when other modules need it. Declare `children: ReactNode` only where accepted, mark optional
children explicitly and use readonly collections for immutable inputs. Prefer type aliases for
application data. Reserve interfaces for inheritance, augmentation or extension. Follow
[React's TypeScript guidance](https://react.dev/learn/typescript).

Use `is`, `has` or `can` for boolean component props and `on` for callbacks. Prefix named
[component-local event handlers](https://react.dev/learn/responding-to-events) with `handle`. Prefer
arrow functions with an explicit `void` or `Promise<void>` return type. Preserve framework, library
and API contracts.

Give each application context a descriptive name ending in `Context`. Read it through a
[custom hook](https://react.dev/learn/reusing-logic-with-custom-hooks) defined alongside the
context. Keep required provider checks in that module. Preserve nullable results for optional
providers.

Default-export [Next.js pages](https://nextjs.org/docs/app/api-reference/file-conventions/page) as
named function declarations ending in `Page`. Use generated `PageProps<"/route">` for route inputs.
Return `ReactElement`, `Promise<ReactElement>` or `never` for redirect-only pages.

Set `lint/style/useComponentExportOnlyModules` to `error` for React frontend code in `apps/web/`
only. Keep exported utility functions in separate files. Allow documented Next.js framework exports
through `allowExportNames` in `apps/web/src/app/` only. Allow `metadata`, `generateMetadata`,
`viewport`, `generateViewport`, `generateStaticParams` and the
[route segment options](https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config)
`dynamic`, `dynamicParams`, `revalidate`, `fetchCache`, `runtime`, `preferredRegion` and
`maxDuration`.

[Biome rule reference](https://biomejs.dev/linter/rules/use-component-export-only-modules/).

### Biome lint domains

Set `linter.domains.next`, `linter.domains.react` and `linter.domains.playwright` to `"recommended"`
in root `biome.json`. Preserve explicitly approved severities. Verify coverage across workspace
packages. See [Biome domains](https://biomejs.dev/linter/domains/).

### Drizzle mutation safeguards

In the `apps/api/**` override in root `biome.json`, set both
[`noDrizzleDeleteWithoutWhere`](https://biomejs.dev/linter/rules/no-drizzle-delete-without-where/)
and
[`noDrizzleUpdateWithoutWhere`](https://biomejs.dev/linter/rules/no-drizzle-update-without-where/)
under `linter.rules.suspicious` with `level: "error"` and `options.drizzleObjectName: ["db", "tx"]`.

Use `db` for the database and `tx` for the active transaction. Call mutations on these variables
directly. Biome 2.6.12 can miss nested calls such as `context.db.delete(...)` and accepts
`.where(undefined)`. Reject missing or undefined filters before executing updates or deletes.
Manually review which rows each filter can affect and retain
[isolation tests](09-testing.md#drizzle-mutation-tests).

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
installed version.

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

| Item                        | Plan                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Table names                 | Plural `snake_case`, e.g. `projects`, `tasks`                                                                                                                                                                                                                                                                                                                                                                                       |
| Column names                | `snake_case`, e.g. `project_id`, `created_at`                                                                                                                                                                                                                                                                                                                                                                                       |
| Original creator            | Prefer `created_by_user_id` when an entity tracks its creator. Keep ownership, comment authorship and activity actors distinct.                                                                                                                                                                                                                                                                                                     |
| Primary keys                | UUIDv7 except for the fixed [settings](03-architecture.md#application-settings) and [authentication key state](03-architecture.md#authentication-key-state) keys and composite keys for [reservations](03-architecture.md#project-key-reservations), [task labels](03-architecture.md#project-labels), [task repositories](03-architecture.md#project-repositories) and [idea links](03-architecture.md#idea-and-task-associations) |
| Primary key column          | `id` for single-column primary keys except [`project_counters.project_id`](03-architecture.md#project-counters), which reuses the project UUID                                                                                                                                                                                                                                                                                      |
| Standard index names        | `<table>_<columns>_idx`. Join column names with underscores in index order.                                                                                                                                                                                                                                                                                                                                                         |
| Foreign keys                | `<entity>_id`, e.g. `workspace_id`                                                                                                                                                                                                                                                                                                                                                                                                  |
| Association tables          | Descriptive names, e.g. `task_labels`                                                                                                                                                                                                                                                                                                                                                                                               |
| Timestamps                  | `TIMESTAMPTZ`                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Calendar dates              | `DATE`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Creation timestamp          | `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`                                                                                                                                                                                                                                                                                                                                                                                     |
| Last modification timestamp | `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`                                                                                                                                                                                                                                                                                                                                                                                     |
| Archive timestamp           | `archived_at`, nullable                                                                                                                                                                                                                                                                                                                                                                                                             |
| Completion timestamp        | `completed_at`, where applicable                                                                                                                                                                                                                                                                                                                                                                                                    |

On applicable tables, let PostgreSQL set both timestamps on insert. Preserve `created_at`. The
backend explicitly sets
[`updated_at = now()`](https://www.postgresql.org/docs/current/functions-datetime.html) only when
stored values change. Preserve both timestamps on unchanged saves and restarts. Avoid timestamp
triggers initially. Use the post-lock clock for
[session creation and replacement](03-architecture.md#session-creation-and-account-wide-revocation)
and [verification timestamps](03-architecture.md#verifications).

Generate UUIDv7 in PostgreSQL with the native
[`uuidv7()`](https://www.postgresql.org/docs/current/functions-uuid.html) function. Use camelCase in
TypeScript and JSON. Keep machine values stable, such as `in_progress` and `in_review`. Translate
labels in the UI.
