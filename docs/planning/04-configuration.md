# Configuration

## Biome schema

Declare `@biomejs/biome` as a development dependency in the root `package.json`. Set `$schema` in
the root `biome.json` to `./node_modules/@biomejs/biome/configuration_schema.json`. The editor can
resolve this file after dependencies are installed. This keeps validation aligned with the installed
version.

[Official Biome configuration reference](https://biomejs.dev/reference/configuration/#schema).

## TypeScript

### Configuration layout

Use native TypeScript [inheritance](https://www.typescriptlang.org/tsconfig/extends.html) without
configuration packages or project references initially.

| File                       | Extends                    | Responsibility                                         |
| -------------------------- | -------------------------- | ------------------------------------------------------ |
| `tsconfig.base.json`       | None                       | Shared strictness, compilation and performance options |
| `tsconfig.json`            | `./tsconfig.base.json`     | Node.js scripts                                        |
| `tsconfig.playwright.json` | `./tsconfig.json`          | Playwright configuration and its browser declarations  |
| `apps/web/tsconfig.json`   | `../../tsconfig.base.json` | Next.js and browser settings                           |
| `apps/api/tsconfig.json`   | `../../tsconfig.base.json` | Fastify and native Node.js settings                    |

Check each configuration separately with `pnpm typecheck`. Keep full declaration checks for both
root configurations.

Keep module settings, libraries, aliases, plugins and file scopes in the consuming configs. Relative
paths resolve from the file that declares them.

Match VS Code autocomplete capitalization for compiler option values, including lowercase `target`
and `lib` entries. Keep option names in their original camelCase.

### Root tooling

Root `tsconfig.json` inherits strictness and `noEmit` from the base. Let `module` determine
resolution. Set `"type": "module"` in the root manifest for the Playwright configuration imports.

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "module": "nodenext",
    "target": "es2026",
    "lib": ["es2026"],
    "types": ["node"]
  },
  "include": ["scripts/**/*.mts"],
  "exclude": ["node_modules"]
}
```

In `tsconfig.playwright.json`, extend `./tsconfig.json`, set `lib` to `["es2026", "dom"]` and
include only `playwright.config.ts` and `playwright.e2e.config.ts`. Playwright declarations
reference browser globals. Keep those globals out of Node.js scripts.

### Module resolution

Set only `compilerOptions.module` for module resolution. Omit `moduleResolution` in both apps
because
[TypeScript infers it from the module setting](https://www.typescriptlang.org/docs/handbook/modules/reference.html).

| File                     | `module`     | Implied `moduleResolution` |
| ------------------------ | ------------ | -------------------------- |
| `apps/web/tsconfig.json` | `"preserve"` | `"bundler"`                |
| `apps/api/tsconfig.json` | `"nodenext"` | `"nodenext"`               |

### Aliases and file scope

Keep application source in `apps/web/src/` and `apps/api/src/`. Paths below are relative to each
application root.

`apps/web/tsconfig.json`

```json
{
  "compilerOptions": {
    "paths": { "@/*": ["./src/*"] },
    "plugins": [{ "name": "next" }]
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", "**/*.mts"],
  "exclude": ["node_modules"]
}
```

Let generated `next-env.d.ts` import the active route declarations. Including both development and
production type directories causes duplicate declarations. Keep `src/next-routes.d.ts` limited to
mapping the generated `JSX.Element` reference to
[React.JSX.Element](https://react.dev/blog/2024/04/25/react-19-upgrade-guide#the-jsx-namespace-in-typescript).
Remove the alias when Next.js generates scoped references.

`apps/api/tsconfig.json` — omit `paths` and `plugins`.

```json
{
  "include": ["src/**/*.ts", "tests/**/*.ts", "drizzle.config.ts"],
  "exclude": ["node_modules"]
}
```

Define the API alias in `apps/api/package.json` so native Node.js resolves imports such as
`#modules/projects/index.ts`.

```json
{
  "imports": { "#modules/*": "./src/modules/*" }
}
```

### JavaScript target and libraries

| Compiler option | Web                                 | API          |
| --------------- | ----------------------------------- | ------------ |
| `target`        | `"es2026"`                          | `"es2026"`   |
| `lib`           | `["dom", "dom.iterable", "es2026"]` | `["es2026"]` |
| `jsx`           | `"react-jsx"`                       | Unset        |

Type declarations do not provide runtime support. Verify newer APIs against the selected Node.js
release and supported browsers.

### JavaScript and asset imports

| Compiler option                | Web     | API     |
| ------------------------------ | ------- | ------- |
| `allowJs`                      | `false` | `false` |
| `checkJs`                      | Unset   | Unset   |
| `allowArbitraryExtensions`     | `true`  | `false` |
| `noUncheckedSideEffectImports` | `true`  | `true`  |

Check CSS imports in the Next.js build. Wildcard declarations can hide missing files from
TypeScript.

### Compilation

| Setting                      | Web    | API        |
| ---------------------------- | ------ | ---------- |
| `noEmit`                     | `true` | `true`     |
| `verbatimModuleSyntax`       | `true` | `true`     |
| `isolatedModules`            | `true` | `true`     |
| `allowImportingTsExtensions` | Unset  | `true`     |
| `package.json` → `type`      | Unset  | `"module"` |

Use each app’s `tsconfig.json` for compiler options. Set the ESM package type in
`apps/api/package.json`. TypeScript checks both apps without emitting JavaScript. Next.js builds the
web app and Node.js runs API TypeScript directly.

### Native TypeScript execution

Set `compilerOptions.erasableSyntaxOnly` to `true` in `apps/api/tsconfig.json` so type checking
catches syntax that [Node.js type stripping](https://nodejs.org/api/typescript.html) cannot execute
directly. Leave it unset in `apps/web/tsconfig.json` because Next.js transforms TypeScript.

### Shared strictness settings

Keep `incremental: true` and `skipLibCheck: false` in `tsconfig.base.json`. Leave `tsBuildInfoFile`
unset. Each application overrides
[`skipLibCheck`](https://www.typescriptlang.org/tsconfig/skipLibCheck.html) to `true` independently.
This skips internal checks of all declaration files in that application, including Taskimum's
[route declarations](../../apps/web/src/next-routes.d.ts). TypeScript still checks how application
code and tests use those types, but inconsistent declarations can reduce accuracy.

- `apps/web/tsconfig.json` — The next-intl plugin declarations reference Webpack types even with
  Turbopack. Hey API declarations reference unused clients and contain circular type aliases. Keep
  [generated contract checks](09-testing.md#foundation-acceptance-checks) strict.
- `apps/api/tsconfig.json` —
  [Drizzle ORM declarations](https://github.com/drizzle-team/drizzle-orm/issues/5187) fail full
  checking, including the PostgreSQL adapter. Playwright's declarations also reference browser
  globals that the Node.js API intentionally excludes. Require
  [database type regression checks](09-testing.md#foundation-acceptance-checks).

Follow the [declaration check schedule](12-implementation-plan.md#declaration-checks). Remove each
application's override once full checks pass without adding unused dependencies, exposing browser
globals to the API, downgrading TypeScript or weakening strictness.

Define these shared compiler options in `tsconfig.base.json`.

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitReturns": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true
  }
}
```

Omit optional properties when no value is intended. Assigning `undefined` explicitly requires the
property type to allow it. This distinction prevents accidental overwrites during object merges.

Verify both apps against third-party and generated types. Report incompatibilities before relaxing
any flag. See the [TypeScript compiler reference](https://www.typescriptlang.org/tsconfig/).

## Next.js

Use `apps/web/next.config.ts` with the App Router and Turbopack.

Apply the [security header baseline](08-security.md#security-headers) through `headers()`.

| Setting                       | Value                       |
| ----------------------------- | --------------------------- |
| `poweredByHeader`             | `false`                     |
| `reactStrictMode`             | Keep the App Router default |
| `typedRoutes`                 | `true`                      |
| `distDir`                     | Keep the default `.next`    |
| `productionBrowserSourceMaps` | `false`                     |

Evaluate experimental features individually against a concrete requirement. Development builds use
`.next/dev`. A separate
[`distDir`](https://nextjs.org/docs/app/api-reference/config/next-config-js/distDir) for browser
tests still rewrites the same `next-env.d.ts`. Run builds sequentially. See
[Next.js configuration](https://nextjs.org/docs/app/api-reference/config/next-config-js) and
[typed routes](https://nextjs.org/docs/app/api-reference/config/typescript).

### Experimental features and error pages

Keep [agent rules](https://nextjs.org/docs/app/api-reference/config/next-config-js/agentRules)
enabled by default. Preserve the generated documentation and upgrade blocks alongside Astryx
guidance in `apps/web/AGENTS.md`. Review upgrades manually.

Enable `experimental.strictRouteTypes` to check route exports and load the active declarations
through `next-env.d.ts`. Recheck development, production and type generation after Next.js upgrades.

In `apps/web/next.config.ts`, explicitly configure
[agent feedback](https://nextjs.org/docs/app/api-reference/config/next-config-js/agentFeedback) and
[security upgrade reminders](https://nextjs.org/docs/app/api-reference/config/next-config-js/agentUpgrade).

```ts
experimental: {
  agentFeedback: false,
  agentUpgrade: "security",
  strictRouteTypes: true,
},
```

Leave
[`experimental.globalNotFound`](https://nextjs.org/docs/app/api-reference/file-conventions/not-found)
disabled and omit it from configuration. Revisit if the root layout prevents `app/not-found.tsx`
from handling unmatched URLs.

Use [Next.js error boundaries](https://nextjs.org/docs/app/getting-started/error-handling), Astryx
components and translated messages. Never expose internal errors or stack traces to users.

| File under `apps/web/src/app/` | Purpose                         |
| ------------------------------ | ------------------------------- |
| `not-found.tsx`                | Custom 404 page                 |
| `error.tsx`                    | Application error boundary      |
| `global-error.tsx`             | Root layout error handling      |
| `loading.tsx`                  | Loading state where appropriate |

The [global error boundary](https://nextjs.org/docs/app/api-reference/file-conventions/error)
replaces the root layout. Give it its own HTML, body, translations, global styles and main landmark.
Use the [registered theme](07-ui-ux.md#theme-registration) independently of the application shell.

### Caching

Render authenticated pages dynamically. Send `Cache-Control: no-store` on sensitive authenticated
responses, including through the web proxy. Use
[fetch](https://nextjs.org/docs/app/api-reference/functions/fetch) with `cache: "no-store"` for
private API requests. Use [React cache()](https://react.dev/reference/react/cache) to deduplicate
repeated reads within one server request. Refresh affected views after mutations using native
Next.js revalidation.

Keep default caching for static assets and optimized images. Leave Cache Components disabled
initially. Measure performance before introducing persistent application caches or Redis.

### Images

Use [Next.js Image](https://nextjs.org/docs/app/api-reference/components/image) with built-in
optimization, default WebP output where supported and quality 75. Keep static assets in
`apps/web/public/`. Allow no remote image hosts initially. Keep `dangerouslyAllowSVG` and
`dangerouslyAllowLocalIP` false. Rely on defaults where they match these settings.

Measure image processing and cache usage before Raspberry Pi deployment. Keep external avatar hosts
out of `remotePatterns` and CSP `img-src` pending
[DEF-022](deferred-decisions.md#taskimum-deferred-decisions).

### Shared providers and navigation

Keep `apps/web/src/app/layout.tsx` a Server Component. Inside `NextIntlClientProvider`, render
`Providers` from `apps/web/src/components/providers.tsx` as a Client Component. Nest the
[Astryx internationalization provider](#internationalization), `Theme` and `LinkProvider` in that
order around `AppFrame`. Let `Providers` own the [appearance](07-ui-ux.md#appearance-preferences)
state and pass the mode and change handler to `AppFrame` as props. Pass server-rendered page content
through as children.

Use `LinkProvider` from `@astryxdesign/core/Link` with `component={Link}` from
[`next/link`](https://nextjs.org/docs/app/api-reference/components/link). Keep Next.js prefetch
defaults. Astryx accepts string destinations. Check internal destinations against
[`Route` from `next`](https://nextjs.org/docs/app/api-reference/config/typescript#statically-typed-links)
at their definition, for example `const projectsRoute = "/" satisfies Route;`.

Inspect rendered links for the extra `to` attribute and verify keyboard navigation and external
links. Between regular pages, verify that the document and appearance selection survive navigation.

Keep standard Next.js routing for unmatched URLs. Use `app/not-found.tsx` to render the
[custom Astryx 404 page](07-ui-ux.md#notifications-and-errors). Verify the HTTP 404 status, keyboard
navigation back to All projects and [appearance persistence](07-ui-ux.md#appearance-preferences)
when Next.js reloads the document.

### Appearance cookie

Read the [appearance preference](07-ui-ux.md#appearance-preferences) in the root layout with
[Next.js cookies](https://nextjs.org/docs/app/api-reference/functions/cookies). This makes routes
dynamic under the current [caching settings](#caching). Use a dedicated Next.js Server Action with
the existing [origin and CSRF checks](08-security.md#csrf-protection). Accept only `system`, `light`
and `dark`. Keep this separate from authentication and Fastify.

| Setting         | Value                                                         |
| --------------- | ------------------------------------------------------------- |
| Local HTTP name | `taskimum.appearance`                                         |
| HTTPS name      | `__Host-taskimum.appearance`                                  |
| Stored values   | `light` or `dark` only, unsigned and unencrypted              |
| Lifetime        | 365 days (`Max-Age=31536000`), renewed only on explicit saves |
| Scope           | `Path=/`, omit `Domain` and `Partitioned`                     |
| Attributes      | `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS only            |
| System          | Clear the matching name and scope with `Max-Age=0`            |

Follow the
[cookie prefix requirements](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#cookie_prefixes).
Allow one appearance save in flight per tab. While it runs, retain only the latest pending choice
and submit it after the current request finishes. This avoids
[racing cookie responses](https://datatracker.ietf.org/doc/html/rfc6265#section-4.1.1).

### Internationalization

Use [next-intl](https://next-intl.dev/docs/getting-started/app-router) with English (`en`) as the
default and only initial locale. Keep URLs free of locale prefixes.

- Configure requests and augment `AppConfig` in `apps/web/src/i18n/request.ts`. Wrap the Next.js
  configuration with [createNextIntlPlugin](https://next-intl.dev/docs/usage/plugin).
- In `apps/web/src/app/layout.tsx`, read the active locale once with `getLocale()` from
  `next-intl/server`. Set `<html lang={locale} dir={getLocaleDirection(locale)}>` so the document
  and Astryx components share the same text direction.
- Keep `NextIntlClientProvider` for Taskimum messages. Nest
  [`InternationalizationProvider`](https://astryx.atmeta.com/docs/internationalization) inside it
  with `locale={locale}` for Astryx component text and built-in accessibility labels. Import the
  provider and `getLocaleDirection` from `@astryxdesign/core/i18n`. No extra package is required.
- Verify the public import in a Turbopack production build. Check server rendering and hydration
  with English and a simulated right-to-left locale. Before adding a second language, test
  mixed-direction names and user content, directional icons and logical CSS properties.
- Use Astryx’s built-in English catalog. When adding a language, load its Astryx catalog through the
  provider’s `messages` prop separately from Taskimum messages. Use `overrides` only when Taskimum
  needs different wording.
- For [typed message arguments](https://next-intl.dev/docs/workflows/typescript#messages-arguments),
  set `experimental.createMessagesDeclaration` to `"./src/messages/en.json"` in the plugin. Keep
  `allowArbitraryExtensions: true` in the web app. Run `pnpm typecheck` to regenerate
  `apps/web/src/messages/en.d.json.ts` after editing messages. Exclude `*.d.json.ts` in that
  directory from Git.
- Store messages in `apps/web/src/messages/en.json`. Use type-safe keys grouped by feature, such as
  `Tasks.create`, and a shared `Common` namespace.
- Avoid hardcoded interface text. Format dates and numbers through next-intl using native `Intl`.

## Environment files

Use `apps/api/.env` with `apps/api/src/config/env.ts` and `apps/web/.env.local` with
`apps/web/src/lib/config/env.ts`. Introduce variables as features require them. Keep database
credentials out of the web application.

### Environment loading

- Use [Next.js built-in loading](https://nextjs.org/docs/app/guides/environment-variables) for the
  web app and [Node.js `--env-file`](https://nodejs.org/api/cli.html#--env-filefile) for local
  Fastify startup. Omit `dotenv` and `dotenv-expand`. Avoid references to other variables in values.
  Escape literal dollar signs as `\$` in Next.js files. Never put secrets in `NEXT_PUBLIC_*`.
- Load only the [designated local file](#environment-template-consistency) for each API, test or
  migration process. Keep credentials separate. Before connecting for local tests or migrations,
  reject inherited database credentials that conflict with the designated file. Node.js gives
  existing environment values precedence. Report conflicting variable names without values.
- Supply CI values through GitHub Actions variables and secrets. Use the deployment environment in
  production. Apply [validation](#environment-validation) to the effective values after loading in
  every environment.

### Environment template consistency

Zod defines each configuration’s variables, types and validation. The committed template defines
their order, comments, blank lines and safe example values. Private files supply local values.
Documentation explains how to use the settings.

| Private local file             | Committed template                     |
| ------------------------------ | -------------------------------------- |
| `apps/web/.env.local`          | `apps/web/.env.example`                |
| `apps/api/.env`                | `apps/api/.env.example`                |
| `apps/api/.env.migration`      | `apps/api/.env.migration.example`      |
| `apps/api/.env.test`           | `apps/api/.env.test.example`           |
| `apps/api/.env.test.migration` | `apps/api/.env.test.migration.example` |

Only values may differ. Match names, ordering, standalone comments and blank lines exactly. Reject
missing, extra, duplicate or commented-out settings and inline comments. Preserve quoted values,
including literal `#` characters. Keep unused optional entries as `NAME=`. Empty entries may use
application defaults where defined.

Use UTF-8 without BOM, LF line endings, exactly one final newline and no trailing whitespace outside
values. Exclude private files from Git. Use only safe placeholders in templates. See
[environment checks](10-development-workflow.md#environment-checks).

### Environment validation

Require `APP_URL` in both apps. Use the [local Next.js address](#local-defaults) in development and
require HTTPS in production. Allow custom ports. Reject embedded credentials, query strings and
fragments. Remove the trailing slash during normalization.

For the MVP, set `APP_URL` to the root of a domain or subdomain, such as `https://example.com` or
`https://tasks.example.com`. Reject a non-root base path such as `/taskimum`. This restriction
applies only to the deployment URL. Application routes such as `/tasks` remain valid.

Centralize application reads of environment variables in each app's `env.ts`. Validate runtime
variables once at application startup with Zod and no additional dependencies.

- Treat empty strings as missing except for `SECURITY_EVENT_RETENTION_DAYS`. Stop the build or
  startup at the relevant validation stage if a required variable is missing or a supplied value is
  invalid.
- Accept only the exact strings `true` and `false` for booleans. Convert numbers explicitly and
  validate their ranges.
- Never supply fallback values for secrets. Report the variable name and reason for failure without
  exposing secret values.

## Fastify

Create the server in `apps/api/src/app.ts` and start it in `apps/api/src/server.ts`. Use graceful
shutdown. See [Fastify server options](https://fastify.dev/docs/latest/Reference/Server/).

| Setting                                                                                                                                                                                           | Value                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Development environment                                                                                                                                                                           | `HOST=127.0.0.1`, `PORT=8000`                                                                                                                                                                                                                                                                                       |
| `logger`                                                                                                                                                                                          | Built-in Pino enabled. Use [LOG_LEVEL](#api-variables-from-planning).                                                                                                                                                                                                                                               |
| [`logController`](https://fastify.dev/docs/latest/Reference/Server/#logcontroller)                                                                                                                | Use `ApiLogController` extending `LogController` with `disableRequestLogging: true` and `requestIdLogLabel: "requestId"`. Use fixed messages for unsafe diagnostics and [custom request logging](10-development-workflow.md#logging).                                                                               |
| `bodyLimit`                                                                                                                                                                                       | 1 MiB (1,048,576 bytes). Increase only for justified routes                                                                                                                                                                                                                                                         |
| `trustProxy`                                                                                                                                                                                      | `false`                                                                                                                                                                                                                                                                                                             |
| `requestIdHeader`                                                                                                                                                                                 | `false` so the server generates request IDs                                                                                                                                                                                                                                                                         |
| [`genReqId`](https://fastify.dev/docs/latest/Reference/Server/#genreqid)                                                                                                                          | Use `() => crypto.randomUUID()` from [Node.js](https://nodejs.org/api/crypto.html#cryptorandomuuidoptions). Use the same UUIDv4 in logs and error responses so requests can be traced across server instances and restarts. Database keys follow the [PostgreSQL conventions](05-coding-conventions.md#postgresql). |
| `http2`                                                                                                                                                                                           | `false`                                                                                                                                                                                                                                                                                                             |
| [`onProtoPoisoning`](https://fastify.dev/docs/latest/Reference/Server/#onprotopoisoning) and [`onConstructorPoisoning`](https://fastify.dev/docs/latest/Reference/Server/#onconstructorpoisoning) | Keep both defaults at `"error"` and omit them from configuration. Reject JSON that triggers either prototype pollution check.                                                                                                                                                                                       |
| [`exposeHeadRoutes`](https://fastify.dev/docs/latest/Reference/Server/#exposeheadroutes)                                                                                                          | Keep the default `true`. Apply the same authentication and authorization rules to automatic `HEAD` routes as to their corresponding `GET` routes.                                                                                                                                                                   |
| [`return503OnClosing`](https://fastify.dev/docs/latest/Reference/Server/#return503onclosing)                                                                                                      | Keep the default `true`. Return `503 Service Unavailable` for new requests that reach Fastify during shutdown.                                                                                                                                                                                                      |

### Route matching

Keep these Fastify `routerOptions` defaults and omit them from configuration.

| Setting                                                                                              | Default            | Effect                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------- |
| [`caseSensitive`](https://fastify.dev/docs/latest/Reference/Server/#casesensitive)                   | `true`             | `/tasks` and `/Tasks` are distinct paths.                                                    |
| [`ignoreTrailingSlash`](https://fastify.dev/docs/latest/Reference/Server/#ignoretrailingslash)       | `false`            | `/tasks` and `/tasks/` are distinct paths.                                                   |
| [`ignoreDuplicateSlashes`](https://fastify.dev/docs/latest/Reference/Server/#ignoreduplicateslashes) | `false`            | Fastify preserves repeated slashes in paths such as `/tasks//123`.                           |
| [`maxParamLength`](https://fastify.dev/docs/latest/Reference/Server/#maxparamlength)                 | `100`              | Limits each path parameter to 100 characters. Revisit if a future route needs longer values. |
| [`querystringParser`](https://fastify.dev/docs/latest/Reference/Server/#querystringparser)           | `fast-querystring` | Use the built-in parser. Leave type conversion and validation to Zod.                        |
| [`useSemicolonDelimiter`](https://fastify.dev/docs/latest/Reference/Server/#usesemicolondelimiter)   | `false`            | Only `?` starts the query string.                                                            |

### Fastify timeouts

Set `requestTimeout: 30_000` to limit receipt of the complete request. Retain the
[Fastify defaults](https://fastify.dev/docs/latest/Reference/Server/#keepalivetimeout) for the two
options below.

| Option             | Default     | Purpose                                   |
| ------------------ | ----------- | ----------------------------------------- |
| `keepAliveTimeout` | `72_000` ms | Wait for another request after a response |
| `pluginTimeout`    | `10_000` ms | Bound plugin initialization               |

Set [handlerTimeout](https://fastify.dev/docs/latest/Reference/Server/#handlertimeout) to `45_000`
ms for ordinary routes. Time spent receiving the body counts toward this deadline. Pass
`request.signal` to cancellable work. Set independent deadlines for external service calls and apply
the [database timeouts](#postgresql-query-and-transaction-timeouts). A timeout response cannot undo
a committed write. Follow the
[duplicate submission rules](03-architecture.md#duplicate-submissions).

Set [connectionTimeout](https://fastify.dev/docs/latest/Reference/Server/#connectiontimeout) to
`60_000` ms so a quiet socket normally outlasts the handler deadline. Node.js also
[checks incomplete requests](https://nodejs.org/api/http.html#httpcreateserveroptions-requestlistener)
periodically, so an idle connection can close earlier. Follow the
[timeout review schedule](12-implementation-plan.md#fastify-timeout-evaluation).

## Local defaults

Bind [Next.js](https://nextjs.org/docs/app/api-reference/cli/next) development and test servers
explicitly to `127.0.0.1` with `--hostname 127.0.0.1`. Bind separate
[Mailpit instances](https://mailpit.axllent.org/docs/configuration/runtime-options/) explicitly to
loopback. Use `--listen 127.0.0.1:8025 --smtp 127.0.0.1:1025` in development and
`--listen 127.0.0.1:8026 --smtp 127.0.0.1:1026` for automated local tests. Use a private instance
per CI job that tests SMTP. Follow the
[Mailpit release checks](10-development-workflow.md#local-environment). Set
`MP_DISABLE_VERSION_CHECK=true` and disable relay and forwarding. Use synthetic recipients and never
inherit production SMTP configuration or credentials in tests.

Use separate development and [browser test hostnames](09-testing.md#browser-test-servers) for cookie
isolation without editing the Windows hosts file.

| Service                       | Default development address      |
| ----------------------------- | -------------------------------- |
| Next.js                       | `http://taskimum.localhost:3000` |
| Fastify                       | `http://127.0.0.1:8000`          |
| PostgreSQL                    | `localhost:5432`                 |
| Development Mailpit web inbox | `http://127.0.0.1:8025`          |
| Development Mailpit SMTP      | `127.0.0.1:1025`                 |

Ports are configurable. Use separate per-app environment files with committed placeholder-only
`.env.example` files. Never log or commit secrets. Keep development and test databases separate.

### Build commit

Supply `GIT_COMMIT_SHA` independently for each deployed application through its build or deployment
pipeline. Keep the full value server-only. Require no runtime Git access. Treat an omitted, empty or
whitespace-only value as unavailable. Otherwise require exactly 40 hexadecimal characters,
case-insensitive. Reject invalid values at startup. Use `GIT_COMMIT_SHA=` in both applications'
`.env.example` files. See [build identification](03-architecture.md#build-identification).

### API variables from planning

| Variable                                        | Purpose                                                                                                                                                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                      | Use `development` (default), `test` or `production`. Set `production` explicitly in deployment.                                                                                                                                                               |
| `HOST`                                          | Bind to `127.0.0.1` in development and tests. Production may specify a different IP on a private network.                                                                                                                                                     |
| `PORT`                                          | Server port                                                                                                                                                                                                                                                   |
| `GIT_COMMIT_SHA`                                | Optional backend [build commit](#build-commit)                                                                                                                                                                                                                |
| [`DATABASE_URL`](#postgresql-connection)        | Required server-only PostgreSQL connection URL                                                                                                                                                                                                                |
| [`DATABASE_SSL`](#postgresql-encryption)        | Boolean. Default to `false` in development and `true` in production.                                                                                                                                                                                          |
| `DATABASE_SSL_CA_FILE`                          | Optional path to a trusted CA certificate for PostgreSQL                                                                                                                                                                                                      |
| [`DATABASE_POOL_MAX`](#postgresql-pool)         | Maximum connections per API process. Default to `10`.                                                                                                                                                                                                         |
| `APP_URL`                                       | Same application base URL as Next.js. Derive the trusted origin with [`new URL(APP_URL).origin`](https://nodejs.org/api/url.html#urlorigin).                                                                                                                  |
| [`OTP_HMAC_SECRET`](#otp-secret-rotation)       | Required server-only secret exclusively for email OTP verification.                                                                                                                                                                                           |
| [`OTP_RATE_LIMIT_SECRET`](#otp-secret-rotation) | Required server-only secret exclusively for OTP accounting identifiers.                                                                                                                                                                                       |
| `INITIAL_OWNER_EMAIL`                           | Server-only. Required only when no owner exists. Apply [initial owner validation](08-security.md#initial-application-owner) after checking PostgreSQL. May be removed after setup.                                                                            |
| `SECURITY_EVENT_RETENTION_DAYS`                 | Set [security event retention](08-security.md#security-events) in whole days from `1` through `365`. Default to `30` only when omitted. Use `30` in templates. Reject blank or invalid values at startup. Unlimited retention is unsupported.                 |
| `INITIAL_REGISTRATION_MODE`                     | Set the [registration mode](08-security.md#registration) only on first setup. Accept `open`, `disabled` and, from M8, `invitation-only`. Default to `open` for local development and `disabled` in production. Stop startup on invalid or unsupported values. |
| `LOG_LEVEL`                                     | [Pino verbosity](10-development-workflow.md#logging). Default to `info` in development and production, `silent` in tests. Allow overrides for troubleshooting.                                                                                                |

### PostgreSQL connection

Use one `DATABASE_URL` per environment for the running API. Keep the host, port and credentials in
the connection URL. Never log either database URL, expose it to the browser or supply fallback
credentials.

- Prefer
  [`postgresql://`](https://www.postgresql.org/docs/current/libpq-connect.html#LIBPQ-CONNSTRING-URIS)
  and accept `postgres://`. Require an explicit database name. Stop startup on a missing or invalid
  URL.
- Use loopback for development and tests. Default to port `5432` and allow custom ports. Use
  explicit credentials and database names. Allow `target_session_attrs=read-write` or
  `target_session_attrs=primary`. Reject duplicate or unsupported parameters and require TLS for
  remote hosts.
- Use `taskimum` for development and `taskimum_test` for
  [database tests](09-testing.md#test-database-safeguards).

### Test database configuration

Create `taskimum_test` and its two roles only on a
[fresh disposable PostgreSQL 19 instance](../development/postgresql.md#disposable-test-setup) for
each API integration or browser run. Restrict both roles to that database.

| Process                         | Role                     | Local file                     | Variable                 |
| ------------------------------- | ------------------------ | ------------------------------ | ------------------------ |
| Test application                | `taskimum_test_app`      | `apps/api/.env.test`           | `DATABASE_URL`           |
| Test migrations and permissions | `taskimum_test_migrator` | `apps/api/.env.test.migration` | `MIGRATION_DATABASE_URL` |

Resolve local files relative to the API package regardless of the working directory. For browser
tests, Playwright supplies `APP_URL` and `PORT` to Fastify. Keep database settings in `.env.test`.
Limit test migration credentials to `pnpm db:migrate:test`, `pnpm db:permissions:test`,
`pnpm auth:init:test` and disposable CI regression checks. In CI, provide isolated credentials to
each process. Stop if test configuration is missing. Never fall back to development settings or give
tests access to production.

### PostgreSQL roles

On a fresh development instance, create only the two Taskimum roles below. Apply
[local connection restrictions](../development/postgresql.md#restrict-local-connections) so each can
connect only to `taskimum`. Preserve existing access restrictions and unrelated roles.

| Process                                           | Role                | Required variable        | Application database privileges                                                 |
| ------------------------------------------------- | ------------------- | ------------------------ | ------------------------------------------------------------------------------- |
| Fastify API                                       | `taskimum_app`      | `DATABASE_URL`           | Read and modify application data. No table creation, alteration or deletion.    |
| Migration, permission or development push command | `taskimum_migrator` | `MIGRATION_DATABASE_URL` | Read and modify application data and create, alter and drop application tables. |

Apply these [privileges](https://www.postgresql.org/docs/19/sql-grant.html) to `taskimum_app`,
`taskimum_test_app` and their deployment equivalent. Allow `SELECT` on all nine tables. For writes,
“All” covers all columns and a dash denies the operation.

| Table                      | INSERT                               | UPDATE columns                                                                                              | DELETE |
| -------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------ |
| `users`                    | All                                  | `name`, `email`, `email_verified`, `updated_at`, `onboarding_completed_at`, `last_login_at`, `auth_version` | —      |
| `sessions`                 | All                                  | `expires_at`, `updated_at`                                                                                  | Yes    |
| `verifications`            | All                                  | `failed_attempts`, `updated_at`                                                                             | Yes    |
| `otp_limits`               | All                                  | `request_times`, `failure_times`, `registration_verification_id`, `registration_expires_at`                 | Yes    |
| `recovery_codes`           | All                                  | `slot` (locking only)                                                                                       | Yes    |
| `authentication_key_state` | —                                    | —                                                                                                           | —      |
| `application_settings`     | `owner_user_id`, `registration_mode` | `registration_mode`, `updated_at`                                                                           | —      |
| `security_events`          | All                                  | —                                                                                                           | Yes    |
| `workspaces`               | All                                  | `name`, `time_zone`, `updated_at`                                                                           | —      |

[Explicit row locks](https://www.postgresql.org/docs/19/sql-select.html) require `UPDATE` on at
least one column. Never update slots in application code. Replace
[recovery sets](03-architecture.md#recovery-codes) by deletion and insertion. Keep
[security event cleanup](08-security.md#security-events) free of explicit locking clauses requiring
`UPDATE`. Enforce the cutoff in the backend because `DELETE` covers all rows. Reserve
[key state](03-architecture.md#authentication-key-state) initialization and changes for explicit
administrative operations outside the API and owner recovery CLI.

Allow runtime database connection and application schema usage only as required. Deny ownership,
schema changes, migration history access, role escalation, grant options, `TRUNCATE`, `REFERENCES`,
`TRIGGER` and `MAINTAIN`. Never grant table-wide writes over a column restriction.

Neither role is a superuser. Keep
[table ownership](https://www.postgresql.org/docs/current/ddl-priv.html) with the migration role.
Keep `MIGRATION_DATABASE_URL` out of `apps/api/.env` and the running API environment.

### Permission provisioning

Run `pnpm db:permissions prepare` before schema changes and `pnpm db:permissions apply` afterwards.
Use `pnpm db:permissions:test` with the same phases for tests and CI. Keep role names outside
generated migrations. Verify the target database, schema, migration owner and runtime role first.

1. Before creating tables, check and correct excessive global and schema-specific
   [default privileges](https://www.postgresql.org/docs/19/sql-alterdefaultprivileges.html) for the
   creating role. A schema restriction cannot cancel a global grant. Verify and commit these
   corrections before schema creation.
2. After schema changes, remove excessive existing table and column grants, apply the
   [matrix](#postgresql-roles) and verify
   [effective privileges](https://www.postgresql.org/docs/19/functions-info.html) in one
   transaction. Check ownership, direct, inherited and `PUBLIC` access. Roll back permission changes
   on verification failure. Require separate administrative correction for broader access the
   migration owner cannot safely remove.
3. Repeat provisioning and verification on installation, migration, rollback and restoration.
   Repeated runs must produce identical permissions for the target schema. Block startup on
   incomplete schema or mismatched privileges. Never grant privileges at application startup.

Provisioning and startup check the nine tables against the
[reviewed PostgreSQL 19 definitions](../../apps/api/src/db/schema-invariants.ts). Check enforced,
validated keys and constraints, foreign key deletion rules, valid indexes, default expressions and
ordered registration modes. Run startup verification in a read-only transaction. Reuse the grant
transaction during provisioning. Keep `IntervalStyle = 'postgres'` and `quote_all_identifiers = off`
[local to verification](https://www.postgresql.org/docs/19/sql-set.html) so pooled connections
retain their settings. Review
[catalog output](https://www.postgresql.org/docs/19/functions-info.html) after schema or PostgreSQL
changes. Equivalent expressions can render differently.

### Drizzle Kit schema discovery

In `apps/api/drizzle.config.ts`, set `schema: "./src/db/schema/*.ts"` to load all
[feature schema files](03-architecture.md#drizzle-schema-organization) directly. Keep only schema
definitions in this directory. Export them from each file without a central `index.ts`. The pattern
does not include nested directories.

### Migration credentials

Only `pnpm db:migrate`, `pnpm db:permissions` and [`pnpm db:push`](#development-database-push) may
load `apps/api/.env.migration` locally. Supply deployment credentials only to the migration and
permission commands. Apply [PostgreSQL encryption requirements](#postgresql-encryption) to all three
commands. Never run them at Fastify startup.

### Development database push

- Allow `pnpm db:push` only in development. Reject test, production, unknown or conflicting settings
  before connecting.
- Validate the effective `MIGRATION_DATABASE_URL`. Require database `taskimum`, role
  `taskimum_migrator` and host `localhost`, `127.0.0.1` or `::1`. Allow custom ports with default
  `5432`. Reject overrides that bypass these checks.
- Development credentials must have no production access. A local tunnel can point to a remote
  database.
- Read `.env.migration` once. Give Kit the validated migration variables from the identity check
  through its child environment. Preserve the session target and application name.
- Show the environment, database, host, port and proposed SQL without credentials. Require explicit
  confirmation before applying changes. Default to cancel and stop if confirmation is unavailable.
- Use [Drizzle Kit Push](https://orm.drizzle.team/docs/drizzle-kit-push) with `verbose: true` and
  `strict: true`. Reject extra arguments, including `--force`. Kit `0.31.11` lacks `--explain`.
  Preview the SQL and cancel to leave the database unchanged. Disable Kit's automatic loading of the
  API environment file.

### PostgreSQL encryption

TLS is optional for local development, local tests and production connections over same-machine
loopback. Require TLS for production connections between machines and for all managed cloud
databases. Never fall back to plaintext when TLS is required.

For every TLS connection, verify both the certificate chain and the database hostname, equivalent to
PostgreSQL's [`verify-full`](https://www.postgresql.org/docs/current/libpq-ssl.html) mode.

Reject `DATABASE_SSL=false` wherever TLS is required. When enabled, set
[Postgres.js SSL options](https://github.com/porsager/postgres#connection-parameters) explicitly
with `rejectUnauthorized: true`. Load the trusted CA from `DATABASE_SSL_CA_FILE` if supplied. Reject
invalid certificates. Reject conflicting TLS parameters in `DATABASE_URL`, including `sslmode`,
`sslcert`, `sslkey` and `sslrootcert`, to prevent conflicting security settings.

### PostgreSQL session identification

Set
[`application_name`](https://www.postgresql.org/docs/current/runtime-config-logging.html#GUC-APPLICATION-NAME)
in code without environment variables or personal data. Use these names to identify connections when
investigating slow queries and connection issues.

| Connection source         | Name                  |
| ------------------------- | --------------------- |
| Fastify API               | `taskimum-api`        |
| Migrations                | `taskimum-migrations` |
| Automated tests           | `taskimum-tests`      |
| Future background workers | `taskimum-worker`     |

### PostgreSQL pool

Share one Postgres.js client pool per API process and await `sql.end()` during graceful shutdown.
Pass `request.signal` to supported operations, including the readiness query.

The `min` and `queue_timeout` options require
[Postgres.js 4 or later](https://github.com/porsager/postgres/releases/tag/v4.0.0). A request
waiting for a new connection can reach either deadline. The two limits overlap.

| Setting                       | Value                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `max`                         | `DATABASE_POOL_MAX` (default `10`)                                                                                                                                                                                                                |
| `min`                         | `0`                                                                                                                                                                                                                                               |
| `idle_timeout`                | `10` seconds                                                                                                                                                                                                                                      |
| `connect_timeout`             | `5` seconds to establish a new connection                                                                                                                                                                                                         |
| `queue_timeout`               | `5` seconds waiting for an available connection. Reassess during performance testing.                                                                                                                                                             |
| Allow process exit while idle | `false`                                                                                                                                                                                                                                           |
| `max_lifetime`                | Omit to use the [Postgres.js default](https://github.com/porsager/postgres#connection-parameters) of 30–60 minutes, randomized per connection.                                                                                                    |
| `prepare`                     | Omit to keep [automatic prepared statements](https://github.com/porsager/postgres#prepared-statements) enabled (`true`) for direct PostgreSQL connections. Reassess before adding an external connection pooler or if compatibility issues arise. |

### PostgreSQL query and transaction timeouts

Apply these limits to application and integration-test connections. Configure migrations and
maintenance independently. Supply
[PostgreSQL server settings](https://www.postgresql.org/docs/19/runtime-config-client.html) and the
[Fastify handler deadline](#fastify-timeouts) in milliseconds.

| Setting                               | Value in milliseconds | Purpose                                                       |
| ------------------------------------- | --------------------- | ------------------------------------------------------------- |
| `statement_timeout`                   | `30_000`              | Cancel a statement that exceeds 30 seconds.                   |
| `lock_timeout`                        | `5_000`               | Limit each lock acquisition attempt to 5 seconds.             |
| `idle_in_transaction_session_timeout` | `60_000`              | End a session idle for 60 seconds inside an open transaction. |
| `transaction_timeout`                 | Unset                 | Avoid a separate limit on total transaction duration.         |

Use Postgres.js `query_timeout: 37` provisionally. Retain the `cancel_timeout` default of 5.
Postgres.js uses **seconds** for both options and the
[connection and queue limits](#postgresql-pool). Keep the existing pool and pipelining settings. No
additional dependency or infrastructure is needed.

For an ordinary query started immediately, allow up to 5 seconds of connection or queue wait and 30
seconds of server execution. The client requests cancellation at 37 seconds. If unanswered, expect
connection closure around 42 seconds, leaving about 3 seconds before Fastify's 45-second deadline.
Request body receipt and sequential queries can exhaust that margin.

The [Postgres.js deadline](https://github.com/porsager/postgres/blob/v4.3.0/README.md#L719-L723)
applies per query. It includes ordinary pool waiting. On reserved connections and inside
transactions, timing starts when each query is sent. Transaction control statements including commit
are covered. Pipelining can delay cancellation. Cursors, streams and listening connections are
excluded.

### Cleanup timeouts

Keep the following provisional [scheduled cleanup](08-security.md#scheduled-cleanup) limits for the
MVP. Start the application-managed execution budget of `4_000` ms when the pooled connection is
acquired. Measure pool wait separately and total elapsed time from the start of the run through
commit or rollback and connection release. The budget cannot guarantee a wall-clock limit on
shutdown.

Use [transaction-local settings](https://www.postgresql.org/docs/19/sql-set.html) so ordinary
requests retain their existing limits. Set `lock_timeout` to `500` ms per lock attempt. Before each
cleanup statement, reserve time for commit or rollback and cap `statement_timeout` at the lesser of
`3_000` ms and the remaining usable budget in whole milliseconds. Stop and roll back if no positive
limit remains.
[Zero disables the timeout](https://www.postgresql.org/docs/19/runtime-config-client.html). Recheck
the budget before committing. Review these limits against
[integration measurements](09-testing.md#product-coverage).

### Database cancellation

Individual limits do not enforce a cumulative transaction deadline.
[Drizzle delegates transactions to Postgres.js](https://github.com/drizzle-team/drizzle-orm/blob/0.45.4/drizzle-orm/src/postgres-js/session.ts#L166).
Check cancellation and remaining handler time between statements and immediately before returning
from the transaction callback. Require [test evidence](09-testing.md#database-cancellation-tests)
before adding a transaction abstraction.

Call [`beforeStatement(tx)`](../../apps/api/src/db/request.ts) immediately before each Drizzle
transaction statement in a request. It shortens the server limit when needed with
[transaction-local settings](https://www.postgresql.org/docs/19/functions-admin.html#FUNCTIONS-ADMIN-SET).
Allow 100 ms for communication and rollback. Stop if that leaves no execution time. Server
cancellation cannot guarantee timely delivery of a response over a silent connection.

Stop further application-controlled work when a handler deadline or client disconnect is observed.
Pass `request.signal` wherever supported. Inspect nested causes through `DrizzleQueryError` and
other wrappers. An outer code or message alone cannot establish the outcome. Never log raw errors,
SQL, parameters or authentication data.

- `QUEUE_TIMEOUT` means the query was never sent. Report temporary unavailability.
- On confirmed PostgreSQL cancellation, stop the operation and roll back the affected transaction. A
  [cancellation request](https://www.postgresql.org/docs/19/protocol-flow.html#PROTOCOL-FLOW-CANCELING-REQUESTS)
  alone cannot confirm cancellation.
- Treat `QUERY_TIMEOUT` caused by `CANCEL_UNANSWERED` and missing commit acknowledgements as unknown
  write outcomes. This includes `CONNECTION_CLOSED` during commit and `CONNECTION_DESTROYED` on
  other pending writes, including pipelined operations.
- Apply the [transaction retry limits](03-architecture.md#transaction-retries) and
  [authentication interruption policy](03-architecture.md#interrupted-authentication).

### Email configuration

Use the [Nodemailer SMTP transport](02-technology-stack.md#authentication-dependencies) with
[Mailpit](https://mailpit.axllent.org/docs/configuration/smtp/) locally. Review production provider
selection and costs separately. Administrators choose the provider.

| API variable          | Local development                   | Production                                   |
| --------------------- | ----------------------------------- | -------------------------------------------- |
| `SMTP_HOST`           | `127.0.0.1`                         | Required                                     |
| `SMTP_PORT`           | `1025`                              | Default `587`. Allow `465` and custom ports. |
| `SMTP_SECURE`         | Optional boolean                    | Optional boolean                             |
| `SMTP_TLS_SERVERNAME` | Omit for unencrypted Mailpit        | Required for TLS with an IP address          |
| `SMTP_USER`           | Optional                            | Required initially                           |
| `SMTP_PASSWORD`       | Optional                            | Required initially                           |
| `EMAIL_FROM`          | `Taskimum <noreply@taskimum.local>` | Required                                     |

Accept integer ports from 1 to 65535. Unless explicitly set, `SMTP_SECURE` defaults to `true` on
port 465 and `false` on all other ports. With `true`, use TLS immediately. With `false` in
production, set Nodemailer’s `requireTLS: true` to require STARTTLS, including on custom ports.
Encryption is optional for isolated Mailpit. Reject incompatible port and TLS settings. Keep
certificate verification enabled. For [TLS](https://nodemailer.com/smtp), use the configured SMTP
hostname automatically. When connecting to an IP address with TLS, including STARTTLS, require
`SMTP_TLS_SERVERNAME` and pass it as `tls.servername`. Accept only a DNS hostname. Reject URLs,
ports, paths and IP literals. Disable `logger`, `debug` and `transactionLog`. Never log credentials,
addresses, codes, SMTP responses, message IDs or message contents.

Set `disableFileAccess: true`, `disableUrlAccess: true` and
[`maxRecipients: 1`](https://nodemailer.com/message) on the transport. The limit counts recipients
after deduplication. Validate exactly one structured recipient before deduplication. Match the
header and explicit [SMTP envelope](https://nodemailer.com/smtp/envelope) recipient. Derive the
envelope sender from validated server configuration. Reject ambiguous syntax, address lists, control
characters and caller-supplied headers or attachments. Omit CC and BCC. Check that the result
confirms exactly the intended recipient. Use independent messages for notifications to two
addresses.

Use these provisional [Nodemailer settings](https://nodemailer.com/smtp) with pooling disabled.
Reassess against delivery measurements, provider restrictions and deployment capacity.

| Setting                  | Value                                                    |
| ------------------------ | -------------------------------------------------------- |
| `dnsTimeout`             | 5,000 ms                                                 |
| `connectionTimeout`      | 10,000 ms including DNS, TCP, TLS, greeting and STARTTLS |
| `greetingTimeout`        | 5,000 ms                                                 |
| `socketTimeout`          | 10,000 ms idle                                           |
| Overall message deadline | 20,000 ms                                                |
| HTTP response margin     | 2,000 ms                                                 |
| Concurrent sends         | 5 per API process                                        |
| Browser OTP reservation  | 20,000 ms after confirmed accounting commit              |

Immediately before [delivery](03-architecture.md#authentication-email-delivery), cap the overall
budget at `45_000 - reply.elapsedTime - 2_000` ms for HTTP requests. Include body receipt in
[elapsed time](https://fastify.dev/docs/latest/Reference/Reply/#elapsedtime). The owner CLI uses the
same overall deadline without the HTTP cap. For both, also cap OTP delivery by remaining validity.
Never start with an exhausted budget.

Use a [per-message signal](https://nodemailer.com/message) combining independent timeout and
shutdown cancellation with
[request cancellation](https://fastify.dev/docs/latest/Reference/Request/#signal) while the HTTP
request is active. Detach request cancellation on successful response completion. Continue under the
original independent deadline. Cancellation alone cannot establish acceptance.

### Authentication configuration

Use the validated public `APP_URL` for authentication. Derive the trusted origin with
`new URL(APP_URL).origin`. Never infer it from request headers. Revisit the shared URL if
authentication moves to a separate domain.

Generate each server-only authentication secret independently from 32 cryptographically random bytes
per environment. Require canonical Base64 that decodes to exactly 32 bytes and re-encodes
identically. Use the decoded bytes. Keep secrets stable across restarts, consistent across API
processes and separate from the database and backups. Reject missing, malformed or identical decoded
keys at startup. Keep one active key per purpose. Never log, reuse or substitute keys.

For each new installation, replace both placeholders in the private API environment file. Generate
each value separately with Node.js `randomBytes(32).toString("base64")`. After migrations and
permissions, run `pnpm auth:init` once with migration privileges. Use `pnpm auth:init:test` for the
separate test installation. The commands read the matching API key pair and migration configuration
and insert only the [fingerprint](03-architecture.md#authentication-key-state) and singleton fields.
Never rerun initialization to resolve an uncertain result, a restore or a mismatch.

### OTP secret rotation

Use `OTP_HMAC_SECRET` for [email codes](08-security.md#email-verification-codes) and
`OTP_RATE_LIMIT_SECRET` for [accounting identifiers](03-architecture.md#otp-coordination).
[Review both every 12 months](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html#key-lifetimes-and-rotation).
Provisionally replace annually during coordinated maintenance. Reassess based on risk and exposure.

| Planned change                    | Minimum wait after confirmed isolation |
| --------------------------------- | -------------------------------------- |
| OTP key only                      | 300 seconds                            |
| Rate-limit key alone or both keys | 900 seconds total                      |

1. Prepare independent replacements securely. Serialize administrative rotations. Atomically set the
   [singleton](03-architecture.md#authentication-key-state) maintenance timestamp when null. Reject
   competing attempts. Block ordinary startup and automatic restarts.
2. Stop admission and drain all API instances, CLI processes, pending delivery and in-flight
   operations. Confirm complete shutdown and absence of protected writes independently. The
   timestamp alone cannot establish isolation.
3. Reset `maintenance_started_at` using PostgreSQL
   [`clock_timestamp()`](https://www.postgresql.org/docs/19/functions-datetime.html) after
   isolation. Count only from this reset. Hold no transaction or connection during the wait. If
   isolation or timing is uncertain, reestablish isolation and restart the full wait.
4. Verify expiration on the primary. For rate-limit changes, require all active windows to expire
   naturally, including OTP, saved code and owner CLI accounting. Never reset live counters.
   Invalidate remaining OTPs, both registration fields and identity change authorizations. Require
   fresh attempts. Preserve sessions and saved codes in routine rotation.
5. Deploy and validate consistent effective keys across every API and CLI environment. In one
   transaction verify the expected maintenance state, publish the fingerprint and clear the
   timestamp. Reopen only after confirmed commit. On lost acknowledgement reconcile on the primary
   without replay. Keep traffic closed on any uncertainty or partial deployment.

On
[suspected compromise](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html),
immediately stop affected operations, isolate old processes, retire exposed secrets and invalidate
outstanding proofs. For an OTP-only emergency invalidate codes immediately instead of waiting for
expiry. Whenever the accounting key changes retain the full 900-second pause before reopening. Never
restore a compromised key. Assess sessions, saved codes and other credentials separately for wider
exposure. Handle [database restoration](10-development-workflow.md#hosting-and-recovery-direction)
separately.

Use startup validation under complete shutdown. Defer overlapping keys, online identifier migration,
distributed coordination, automatic replacement, per-request fingerprint checks and dedicated secret
infrastructure until operational needs justify them.

### Web variables from planning

Validate private runtime variables at
[Next.js server startup](https://nextjs.org/docs/app/guides/instrumentation). Start without
[`NEXT_PUBLIC_` variables](https://nextjs.org/docs/app/guides/environment-variables). Add them only
when browser code needs the value. Validate them during the build because Next.js embeds their
values in the browser bundle. Never expose secrets this way.

| Variable         | Purpose                                                                               |
| ---------------- | ------------------------------------------------------------------------------------- |
| `API_BASE_URL`   | Required Fastify address for the Next.js server only. Never expose it to the browser. |
| `APP_URL`        | Application base URL shared with Fastify                                              |
| `GIT_COMMIT_SHA` | Optional frontend [build commit](#build-commit)                                       |

Use `API_BASE_URL=http://127.0.0.1:8000` in development. In production, require HTTPS unless traffic
stays within a trusted, isolated network where HTTP is permitted. Allow custom ports. Reject
embedded credentials, query strings and fragments. Remove the trailing slash during normalization.
Keep `/api/v1` in the API routes, separate from the base URL.

Declare `server-only@^0.0.1` in `apps/web/package.json` so Biome can resolve
[`import "server-only"`](https://nextjs.org/docs/app/getting-started/server-and-client-components#preventing-environment-poisoning).
Use the marker in private API and runtime configuration modules so Next.js rejects client imports.

Use `apps/web/src/lib/config/env.ts` for runtime access. The web package maps `#env-schema` to
`./src/lib/config/schema.mts` so the root template check can reuse validation without loading
runtime settings. Allow production HTTP only on loopback until the deployment review confirms
another isolated network.

| Area                               | Plan                                             |
| ---------------------------------- | ------------------------------------------------ |
| Environment loading                | Native Node.js and Next.js                       |
| Configuration ownership            | Per application                                  |
| Configuration validation           | Zod                                              |
| Configuration access               | Centralized typed modules                        |
| Secrets                            | Environment files and native platform mechanisms |
| Public variables                   | Only when necessary                              |
| Infrastructure                     | Shared Pi, isolated project credentials          |
| Startup                            | Fail fast for invalid essential configuration    |
| Database migrations                | Explicit command                                 |
| Database permissions               | Separate runtime and migration roles             |
| Shutdown                           | Native signals and Fastify lifecycle hooks       |
| Optional integrations              | Explicitly enabled and validated                 |
| Additional configuration libraries | None initially                                   |
| Dedicated secrets manager          | Deferred                                         |

## Workspace toolchain

Apply the [version and caret policy](decisions.md#dependency-selection) at first use and on
upgrades.

- Use Node.js `26.15.1` from [`.node-version`](../../.node-version) and pnpm `12.30.1`.
- The [root manifest](../../package.json) is private. Set `engines.node` to `>=26.15.1 <27` and
  `packageManager` to `pnpm@12.30.1`. Keep tooling ranges there and resolutions in the lockfile.
- Use one shared `pnpm-lock.yaml` at the repository root for all workspace projects.
- [Workspace settings](../../pnpm-workspace.yaml)

```yaml
packages:
  - "apps/*"
savePrefix: "^"
saveExact: false
strictPeerDependencies: true
autoInstallPeers: true
minimumReleaseAge: 480
minimumReleaseAgeStrict: true
strictDepBuilds: true
overrides:
  "@esbuild-kit/core-utils@3.3.2>esbuild": "0.25.12"
  "@hey-api/json-schema-ref-parser@0.0.0-next-20260930190945>js-yaml": "5.6.1"
  "htmlparser2@10.1.0>domutils": "4.1.2"
  "micromark-extension-math@3.1.0>katex": "0.18.2"
patchedDependencies:
  "drizzle-kit@0.31.11": patches/drizzle-kit@0.31.11.patch
  "fastify@5.12.10": patches/fastify@5.12.10.patch
allowBuilds:
  "@astryxdesign/core": false
  "@astryxdesign/cli": false
  "@parcel/watcher": false
  "@swc/core": false
  esbuild: false
```

No blanket build approval or age exemptions. Review native bindings with the scripts denied. Add a
targeted override only for a verified blocker with explicit approval.

Override only `@hey-api/json-schema-ref-parser@0.0.0-next-20260930190945>js-yaml` at `5.6.1` for the
[parser advisory](https://github.com/advisories/GHSA-r3ph-w7gj-g6xm). Require a clean audit,
TypeScript 7 checks, reproducible types-only generation and a production build. Recheck on upgrades
and remove the override once the parser resolves a fixed version without it.

For Drizzle Kit's deprecated loader, override only the affected
[esbuild dependency](https://github.com/advisories/GHSA-67mh-4wv8-2f99). Require passing schema
generation, push, type checks, build and audit. Recheck the loader on upgrades and remove the
override when the dependency chain is safe without it.

Apply a temporary [pnpm patch](https://pnpm.io/cli/patch) to `drizzle-kit@0.31.11` for PostgreSQL
push. Both confirmation prompts require a submitted Yes. Escape must cancel. Return a nonzero exit
code on [push errors](https://github.com/drizzle-team/drizzle-orm/issues/6192). Recheck on upgrades
and remove the patch when a stable release passes the
[push regression checks](09-testing.md#development-push-safeguards) without it.

Apply a temporary pnpm patch to `fastify@5.12.10` for
[Fastify #7348](https://github.com/fastify/fastify/issues/7348). Fully reading a request body must
leave the [handler timeout](#fastify-timeouts) and cancellation signal active. Review the patch at
each Fastify upgrade. Remove it when a stable release passes the
[HTTP regression check](09-testing.md#handler-timeout-check) without it.

For the Astryx CLI, override only the affected parser's
[domutils dependency](https://github.com/advisories/GHSA-42h4-gpjh-8xhf). Require passing CLI,
parser, production build and audit checks. Remove the override once upstream resolves a fixed
version.

For the [KaTeX advisory](https://github.com/advisories/GHSA-238p-pmpm-9mq7), allow only
`micromark-extension-math@3.1.0>katex: 0.18.2` under `overrides` for Markdown tooling. Keep it only
if the audit and Markdown checks pass. Remove it when the upstream range resolves to a patched
version without it.

[pnpm configuration](https://pnpm.io/settings) and [peer checks](https://pnpm.io/cli/peers).
