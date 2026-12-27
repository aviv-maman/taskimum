# Security and authentication

## Security verification

Use [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) to
select checks relevant to each feature. Formal certification is outside scope. Consult the
[OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/),
[API Security Top 10](https://owasp.org/API-Security/) and current documentation for each security
component.

Before coding, review the architecture and security requirements with the
[security skills](11-ai-agents.md#security-skills). Before each milestone, identify applicable risks
and acceptance tests. Apply secure coding guidance during implementation and review changes with
relevant tests. At milestone completion, verify findings against the code, resolve confirmed issues
and retest. Repeat a comprehensive security and deployment review before production.

Automate checks for dependency vulnerabilities, exposed secrets and
[workflow security](10-development-workflow.md#ci-security). Keep strict TypeScript and Biome
checks. Test authentication, resource permissions, workspace and project isolation,
[database privileges](09-testing.md#database-permission-tests), input validation, security headers
and cookies. Verify [backup recovery](10-development-workflow.md#hosting-and-recovery-direction)
without enabling automatic backups by default.

## Trust boundaries

Use server-side sessions backed by PostgreSQL and recent authentication for sensitive actions.
Derive the actor on the server. Fastify services must check ownership and scope every resource query
even if the web route already checked the session. Separate database runtime and migration roles.

| Area                    | Plan                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security model          | Least privilege and deny by default                                                                                                                                             |
| Authentication          | Taskimum’s [passwordless workflows](#account-lifecycle) in Fastify. Review relevant [dependency advisories](decisions.md#dependency-selection) and prioritize applicable fixes. |
| Authorization           | Backend business services                                                                                                                                                       |
| Database security       | Restricted roles, scoped queries and constraints                                                                                                                                |
| RLS                     | Deferred, subject to future review                                                                                                                                              |
| Browser security        | Native security mechanisms                                                                                                                                                      |
| Rich-text security      | Validate supported content types, links and document size on the server. Render content safely.                                                                                 |
| MCP security            | Scoped, revocable delegated permissions                                                                                                                                         |
| Rate limiting           | Fastify plugin                                                                                                                                                                  |
| Infrastructure security | Shared services with project isolation                                                                                                                                          |
| Dependency security     | Automated scanning and reviewed updates                                                                                                                                         |
| Threat modeling         | Living Markdown document                                                                                                                                                        |
| Security testing        | From the beginning                                                                                                                                                              |
| Security skills         | Review [applicable skills](11-ai-agents.md#security-skills) before coding                                                                                                       |
| Custom cryptography     | None                                                                                                                                                                            |

| Threat                             | Primary mitigation                               |
| ---------------------------------- | ------------------------------------------------ |
| Broken access control              | Resource-level authorization and scoped queries  |
| SQL injection                      | Parameterized Drizzle queries                    |
| Cross-site scripting (XSS)         | React escaping, safe rich-text rendering and CSP |
| Cross-site request forgery (CSRF)  | Cookie protections and request-origin validation |
| Authentication abuse               | Rate limiting and OTP safeguards                 |
| Server-side request forgery (SSRF) | Restrict server-side outbound requests           |
| Sensitive data exposure            | Secret isolation and safe logging                |
| Mass assignment                    | Explicitly permitted mutation fields             |
| Denial of service                  | Request limits, timeouts and bounded queries     |
| Dependency vulnerabilities         | Dependency scanning and controlled updates       |

Use native Next.js headers and `@fastify/rate-limit`. Review these controls per environment before
implementation.

| Mechanism                     | Purpose                                         |
| ----------------------------- | ----------------------------------------------- |
| Content Security Policy (CSP) | Restrict executable and external content        |
| `HttpOnly` cookies            | Prevent JavaScript from reading session cookies |
| `Secure` cookies              | Restrict cookies to secure connections          |
| `SameSite` cookies            | Reduce cross-site request risks                 |

### Comment permissions

Enforce [comment authorship](03-architecture.md#comment-authorship) in the backend on every edit or
deletion, subject to current project permissions. A human may edit only comments matching their user
ID with a null connection ID. For agent edits, require the original connection ID, its responsible
user and an active project write grant. Revocation immediately ends editing access. Neither humans
nor other connections may rewrite an agent comment.

After confirmation, a user may delete their own human comments and comments made through their own
connections. This deletion right survives connection revocation while the user retains project
permissions. Neither the user nor a replacement connection may edit those comments. This does not
grant deletion through MCP.

### Document content validation

Validate the [document editor state](03-architecture.md#document-storage) and both
[size limits](03-architecture.md#document-size-limits) on the server before saving, including after
Markdown conversion. Reject malformed structures, JSON `null` and root-only states. A blank document
with an empty paragraph is valid. Reuse the
[description node and property restrictions](#task-description-validation) with document-specific
limits. Enforce [Markdown import restrictions](06-product-requirements.md#markdown-transfer) before
conversion. Never execute raw HTML. Sanitize export filenames to prevent path traversal.

### Task description validation

On the server, allow only the Lexical node types and properties needed for
[supported task formatting](06-product-requirements.md#task-model). Apply the
[task link rules](#task-link-security) and enforce
[description limits](03-architecture.md#task-descriptions). Reject the entire submission with a
clear error for unknown types or properties, arbitrary CSS, executable HTML or JavaScript, embedded
videos, iframes, images or attachments. Never silently strip unsupported content. Preserve HTML and
JavaScript examples as literal text.

### Task link security

Apply these rules to links embedded in documents and in task, idea and milestone descriptions and to
standalone links for tasks and ideas. In both frontend and backend, require a URL, trim surrounding
whitespace and parse external URLs with the
[URL API](https://nodejs.org/api/url.html#the-whatwg-url-api) without a base URL. Reject serialized
URLs (`url.href`) exceeding 8 KiB (8,192 UTF-8 bytes). Never truncate a URL. Allow only absolute
HTTP and HTTPS URLs with a host and no embedded username or password. Reject malformed or relative
URLs and all other schemes, including `javascript:`, `data:` and `file:`. Do not automatically fetch
destinations on the server or generate link previews.

### Repository URL validation

For the MVP, apply the [HTTP and HTTPS validation rules](#task-link-security) to repository web
links, including the serialized size limit. Accept self-hosted HTTP addresses, including localhost
and custom ports. Reject SSH URLs and Git addresses such as `git@github.com:example/frontend.git`.
Validate locally without fetching the URL or checking whether the repository exists.

## Session lifetime and renewal

A session lasts seven days (604800 seconds) from creation or the last successful renewal. Renewal
becomes due after at least 24 hours (86400 seconds). Earlier activity does not restart the seven
days. The provisional durations reduce repeat sign-ins for the personal, self-hosted MVP but leave
unattended sessions usable longer. Reassess them before public deployment using
[OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html#session-expiration).

Use [interaction-driven renewal](03-architecture.md#browser-session-renewal) through Taskimum's
filtered API. For both modes require [origin and CSRF checks](#csrf-protection),
[rate limits](#rate-limiting), the existing HttpOnly cookie, verified session ownership and
non-cacheable responses. Forward updated cookies through a
[Next.js Route Handler](https://nextjs.org/docs/app/api-reference/functions/cookies).

Use elapsed hours and [PostgreSQL time](03-architecture.md#sessions) for all calculations.

| Value                | Rule                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Absolute deadline    | Original `created_at` + 720 hours                                                                                                |
| Effective expiration | Earlier of `expires_at` and the absolute deadline                                                                                |
| Proposed expiration  | Earlier of database time + 168 hours and the absolute deadline                                                                   |
| `renewAfter`         | Return `null` first if `expires_at` reaches or exceeds the absolute deadline. Otherwise use `expires_at` − 168 hours + 24 hours. |

On every authenticated Fastify route, reject revoked sessions and require sign-in at or after
effective expiration, independently of cookies and cleanup. For `renew`, extend only a valid session
at or after `renewAfter` when the proposed expiration is later than the effective expiration. Never
derive eligibility from `updated_at`. Once capped, suppress extension requests and writes. Preserve
the [freshness window](#recent-authentication). Concurrent renewals must never shorten a session,
exceed its deadline or recreate a deleted session.

Fastify supplies `renewAfter` in filtered current-session and renewal responses. This scheduling
hint is the next eligible [UTC timestamp](03-architecture.md#dates-and-timestamps), at or before the
current time when due and beneficial, or `null` once capped. Account for browser clock skew and
changes, preferring reliable server response timing information. Never trust client timing for
authorization. Never expose session tokens, cookie contents or internal session objects in JSON.

If another tab has renewed, return current metadata without another write.

### Session lookup failures

Require sign-in only on confirmed missing or invalid authentication for the current session (`401`),
including expiry or revocation. Preserve the session on permission or CSRF rejection (`403`) and
throttling (`429`). Return `503` for temporary database or API unavailability.

Treat timeouts, network failures, gateway failures and unexpected server errors as inconclusive.
Withhold new protected data and operations until validation succeeds. Keep the cookie and preserve
existing client state and unsaved work provisionally in memory where possible. Never redirect to
sign-in or clear the cookie solely because validation failed to complete. Never automatically replay
an interrupted write. Follow the separate cleanup rules for [explicit sign-out](#sign-out).

### Session cookie recovery

For `cookie-only`, require the original valid credential. Revalidate ownership and both expiration
deadlines on the primary with a read-only lookup, without an exclusive session lock or a write.
Reissue only for a valid session, including a capped one. Preserve both deadlines, token,
timestamps, freshness and `renewAfter`. If the original cookie has expired or is unavailable,
require fresh sign-in. Use no separate recovery credential.

## Recent authentication

Enforce a 15-minute freshness window on every protected Fastify route. Recheck it immediately before
the operation, after acquiring all required locks. Sample PostgreSQL
[`clock_timestamp()`](https://www.postgresql.org/docs/19/functions-datetime.html) once at that
point. Require email OTP reauthentication when that instant is at or after
`sessions.created_at + interval '900 seconds'`. Allow no grace period. Derive freshness without
another column. Activity, renewal and cookie-only recovery do not restart the window.

Require recent authentication for [email changes](#email-changes) in addition to verifying both
addresses, initial [recovery code issuance](#regular-user-recovery), manual regeneration and
[repair](#recovery-code-repair), adding or removing passkeys, linking or unlinking GitHub, changing
registration mode,
[permanent project deletion](06-product-requirements.md#permanent-project-deletion) and permanent
account deletion where permitted. Preserve [owner protections](#owner-account-protection). Creating
or editing tasks, changing the display name and signing out need no freshness check. Individual
project resources retain their existing confirmation and version safeguards without an extra OTP.
Archiving or restoring a project and revoking another session also require no freshness check.

[Workspace access](#workspace-authorization), including renaming the workspace and changing its time
zone, requires no additional OTP or freshness check.

### OTP reauthentication

Before issuance, resend and verification, authenticate the initiating session using only the
HttpOnly cookie and validate the account. Compare its database session UUID with
[`expectedSessionId`](03-architecture.md#reauthentication-contracts). This untrusted precondition
cannot authenticate or select a session. Reject a mismatch before consuming or issuing a code or
charging OTP accounting. Keep client-supplied session IDs out of
[renewal requests](03-architecture.md#browser-session-renewal).

Derive the verified email exclusively from the authenticated account. Reject client-supplied email
addresses, user IDs, authentication versions, purposes and profile overrides. Never register a user
during reauthentication. Describe the code as a sign-in code in the email.

At [guarded account lookup](03-architecture.md#guarded-account-lookup) and again under the
[replacement locks](03-architecture.md#session-replacement), require one existing account matching
the original authenticated user ID and [normalized email](#email-normalization) with
`emailVerified === true`. Reject missing, incomplete, ambiguous or changed identities with a generic
authentication error. Reject before account promotion, linked-account removal or unrelated session
revocation. Preserve first verification for the [initial owner](#initial-application-owner) during
ordinary sign-in even with registration disabled. Owners follow the same reauthentication rules as
everyone else.

Use the `sign-in` purpose for both flows. A valid code for the same account can be used in either
flow. Share [rate limits](#otp-rate-limits), attempt budgets, the resend cooldown and rotation. Keep
email-change and recovery purposes separate. Require successful code consumption and session
replacement to establish freshness. An incorrect code leaves an otherwise valid session and its
freshness unchanged.

Preserve the original trusted session UUID, user UUID, normalized email and exact `auth_version`
through independent consumption and [atomic replacement](03-architecture.md#session-replacement). If
the initiating session changes after consumption, reject replacement and keep the OTP spent. Never
adopt a different session, even for the same account.

After reauthentication, require [explicit confirmation](07-ui-ux.md#reauthentication-prompt) and a
new submission. Recheck authorization, ownership, resource state, version, freshness and all
applicable confirmations and verification requirements. Never automatically execute or resubmit the
protected action.

### Interrupted reauthentication

Withhold the replacement cookie and success on failure or an uncertain commit. After a rollback,
require another code. Never automatically replay OTP consumption, session creation or the protected
action. A rollback leaves the original session subject to normal expiry and revocation. Never
recreate a superseded session, exchange its credential for the replacement or use it to revoke the
replacement.

- Apply
  [bounded reconciliation and targeted cleanup](03-architecture.md#interrupted-authentication). When
  delivery is uncertain, validate the credential the browser actually presents against the primary
  database. Resume confirmation only if the valid session can be reliably identified as the intended
  replacement. Freshness alone cannot establish this. Otherwise discard the pending action and
  require a new deliberate attempt under the currently authenticated account. Require fresh sign-in
  if only the invalidated cookie remains.
- An undelivered, unused session can remain until its initial seven-day expiry and scheduled cleanup
  unless revoked earlier. Include it in session management, individual and global revocation and
  account recovery. Never log credentials. Accept this MVP limitation without pending state, a
  browser acknowledgement protocol or another recovery credential.

Coordinate sign-in, replacement, renewal, cookie recovery and sign-out across tabs. If replacement
commits first, a sign-out carrying the superseded cookie cannot establish replacement revocation.
Reconcile current authentication state before reporting the result. Database checks remain
authoritative even without browser coordination.

## Session navigation and privacy

Only accept validated internal destinations for sign-in redirects. Fall back to All projects for
missing or invalid destinations. Never reveal whether a private resource exists to an unauthorized
caller. Enforce resource authorization independently of redirect validation.

Reject external, protocol-relative and ambiguous destinations. Require deliberate sign-out before
switching accounts. If the browser already has a valid session, reject stale ordinary sign-in or
registration actions on the server and preserve that session. Check before issuing or consuming an
OTP whenever the conflict is knowable. Reconcile the actual browser credential before continuing.
Treat inconclusive session validation as a [temporary failure](#session-lookup-failures).

On session expiry, require sign-in and preserve only the validated internal destination. Follow
[sign-out cleanup](07-ui-ux.md#session-expiry-and-sign-out) and
[OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## Workspace authorization

For every [workspace request](03-architecture.md#workspace-settings), Fastify independently requires
a [valid session](#session-cookies), completed onboarding and
[direct ownership](03-architecture.md#workspace-ownership). Enforce isolation in the service under
[DEF-002](deferred-decisions.md#deferred-decisions). Scope every read and update to the
authenticated user's UUID and, on slug routes, the requested slug. Never accept a caller-supplied
owner ID or grant an application owner an exception. Return equivalent
[404 responses](https://www.rfc-editor.org/rfc/rfc9110.html#name-404-not-found) for inaccessible and
unknown slugs without disclosing ownership.

For updates, extend the [identity lock order](03-architecture.md#identity-lock-order) by locking the
user, then the initiating session, then the owned workspace. After any lock waits, recheck identity,
onboarding, session validity including both expiry deadlines, and ownership before checking for edit
conflicts or writing. Serialize saves and revocations in lock order.

Protect Next.js pages and Server Actions independently. Apply
[destination validation](#session-navigation-and-privacy) and
[cross-tab cleanup](03-architecture.md#cross-tab-authentication). Reject stale submissions after an
account switch. Discard delayed reads, saves and conflict responses from the previous account.

## Session token storage

Use [server-side sessions](03-architecture.md#sessions). Generate a fresh opaque token for each new
or replacement session with
[`crypto.randomBytes(32)`](https://nodejs.org/api/crypto.html#cryptorandombytessize-callback) (256
bits), independently of the PostgreSQL UUIDv7 session ID. Encode the token as 43 Base64url
characters without padding. Store only the
[SHA-256 digest](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html#server-side-session-token-storage)
of the original 32 bytes. Use Node.js built-ins without an additional dependency or hashing secret.

Before decoding, require exactly 43 characters from `A–Z`, `a–z`, `0–9`, `-` and `_` with
[zero unused bits](https://www.rfc-editor.org/rfc/rfc4648.html#section-3.5) in the final character.
Require exactly 32 decoded bytes and an exact match after re-encoding.
[Node.js decoding](https://nodejs.org/api/buffer.html#buffers-and-character-encodings) also accepts
ordinary Base64. Reject malformed credentials generically. Hash the decoded bytes for lookup. Never
authenticate with a session UUID or stored digest.

Issue the credential only after confirmed transaction commit. Preserve the original browser-supplied
credential during renewal and [cookie-only recovery](#session-cookie-recovery). Require fresh
sign-in if it is unavailable. Restrict database and backup access. Store
[authentication secrets](04-configuration.md#authentication-configuration) separately from database
backups. Exclude tokens, digests, cookies and sensitive parameters from logs and diagnostics. Revoke
all sessions on account recovery.

Authenticate browsers exclusively with an unsigned [HttpOnly cookie](#session-cookies). Disable
browser bearer authentication. Deliver the credential only via `Set-Cookie`. Never expose the digest
to the browser or put either value in response bodies or JavaScript-managed storage.

### Browser authentication responses

Fastify must explicitly allowlist response fields for every exposed authentication route, including
future passkey and OAuth flows. Never forward arbitrary authentication payloads after removing
individual fields. Preserve each required `Set-Cookie` header separately.

| Operation              | Browser response                                                                 |
| ---------------------- | -------------------------------------------------------------------------------- |
| OTP sign-in            | Approved user and authentication metadata                                        |
| Current session        | Approved user and session metadata including `sessionId` (UUID) and `renewAfter` |
| Session renewal        | Updated scheduling metadata or a safe error                                      |
| Session list           | Session UUID, device information, timestamps and current-session indicator       |
| Individual revocation  | Success or safe error                                                            |
| Sign-out               | Success or safe error with cookie removal                                        |
| Authentication failure | Sanitized error                                                                  |

### Session management

| Fastify endpoint                           | Operation                       | Security event   |
| ------------------------------------------ | ------------------------------- | ---------------- |
| `GET /api/v1/sessions`                     | List the user's active sessions | None             |
| `POST /api/v1/sessions/current/sign-out`   | Sign out of the current session | `sign_out`       |
| `POST /api/v1/sessions/sign-out-all`       | Sign out everywhere             | `sign_out_all`   |
| `POST /api/v1/sessions/{sessionId}/revoke` | Revoke another session by UUID  | `session_revoke` |

Use Next.js Server Actions for these mutations. Require no additional OTP. Enforce
[origin and CSRF checks](#csrf-protection) before mutation or cookie cleanup, including fallback
removal. Apply [rate limits](#rate-limiting) and `Cache-Control: no-store` to these endpoints,
including errors. Never automatically replay mutations. Use no additional dependency or service.

### Individual session revocation

Authenticate the caller. In one transaction follow the
[identity lock order](03-architecture.md#identity-lock-order). Scope both session lookups to the
authenticated user. Under the locks revalidate the initiating session, ownership and both expiration
deadlines. Require a distinct active target. Return the same generic unavailable-session error for
missing or inaccessible targets.

Delete only the target by session UUID and verified user ID. Confirm revocation before reporting
success. Preserve the initiating session, its cookie, unrelated sessions and `auth_version` on every
outcome. The affected device loses access on its next authenticated request. For the current session
use [sign-out](#sign-out) instead.

### Sign-out

For [current-session sign-out](#session-management), establish the server outcome independently of
browser cleanup.

1. Fastify verifies the current session without renewing it. Retain the original session UUID and
   authenticated user ID for confirmation.
2. Delete once by the verified session UUID and user ID with
   [`DELETE ... RETURNING`](https://www.postgresql.org/docs/19/sql-delete.html). A matching deletion
   with [confirmed commit](https://www.postgresql.org/docs/19/sql-commit.html) needs no second
   lookup. Never automatically retry. Respect
   [cancellation deadlines](04-configuration.md#database-cancellation).
3. If unresolved, reconcile within the remaining budget using a read-only primary database lookup by
   both original IDs when available. Under
   [Read Committed](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-READ-COMMITTED), an
   active row can remain visible during an uncommitted deletion. Its presence alone cannot establish
   failure.

Record the server-side result under the [sign-out event policy](#sign-out-event-persistence).

| Evidence                                                                   | Server result                | `sign_out` outcome             |
| -------------------------------------------------------------------------- | ---------------------------- | ------------------------------ |
| Matching deletion with confirmed commit or independently confirmed absence | Idempotent success           | `success`                      |
| Definitive deletion failure and confirmed active session                   | Confirmed revocation failure | `failure`                      |
| A security restriction prevents the operation                              | Blocked                      | `blocked`                      |
| Deletion may still be running or confirmation unavailable                  | Revocation unresolved        | `unconfirmed`                  |
| Missing or invalid cookie                                                  | Local cleanup only           | No successful revocation event |

For sign-out everywhere, follow
[account-wide revocation](03-architecture.md#session-creation-and-account-wide-revocation). A
superseded credential cannot authorize it. After an uncertain commit, neither absence of the
initiating session nor a higher `auth_version` proves that this operation revoked every session.
Keep the result unresolved without conclusive evidence. For inconclusive `sign_out_all` and
`session_revoke` operations, use only a sanitized
[operational warning](#security-event-types-and-outcomes). Reserve `unconfirmed` for `sign_out`.

Never interpret a failed lookup as absence. Return HTTP 503 with
[Problem Details](03-architecture.md#validation-and-error-handling) for temporary service failures.
Only current-session sign-out may return `503 SESSION_STILL_ACTIVE`. Require a definitive deletion
failure and a separate read confirming the original session is valid under both expiration limits.
Use `503 SERVICE_UNAVAILABLE` when the outcome remains unresolved. Preserve the normal status for
other errors.

Always attempt local cleanup for legitimate current-session and account-wide sign-out requests, even
during outages. Never remove the initiating cookie for individual revocation. Forward each removal
header separately. If Fastify is unavailable or omits required removal headers,
[Next.js](https://nextjs.org/docs/app/api-reference/functions/cookies) must expire the affected
Taskimum authentication cookies with an empty value and `maxAge: 0`. Preserve unrelated cookies. Use
only known [cookie definitions](#session-cookies), matching names, secure prefixes, paths and domain
scope. Centralize definitions where practical. Follow the
[browser cleanup and warnings](07-ui-ux.md#session-expiry-and-sign-out). If Fastify is unavailable,
warn that server revocation is unconfirmed after local cleanup.

For malformed or duplicate credentials, allow only **local cleanup** on an explicit sign-out POST.
Use an identifiable Next.js cleanup path when necessary. Never infer sign-out from undocumented
[Server Action identifiers](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#execution-order).
Independently enforce [origin and CSRF checks](#csrf-protection) before expiring only the known
Taskimum authentication cookies. Never forward ambiguous credentials, perform authenticated database
mutations with invalid credentials or claim confirmed server revocation. Reject all other
authentication operations with invalid credentials generically.

### Authentication logging

For routine authentication diagnostics allow only severity, an approved event identifier and the
request ID. Follow the separate [sign-out warning rules](#sign-out-event-persistence) if event
persistence fails. Discard arbitrary library messages and arguments, raw exceptions, SQL,
parameters, tokens, cookies, OTPs and verification identifiers.

## Session cookies

On every authenticated Fastify request, validate the session on the PostgreSQL primary using the
[indexed token digest](03-architecture.md#sessions). Reuse the result only within that request and
repeat required checks under transaction locks. Disable cross-request session caching so revocation
takes effect on the next request.

Select the cookie by the validated
[application URL](04-configuration.md#authentication-configuration). Require HTTPS in production.
Never accept the development cookie as a production credential.

| Browser environment                   | Name                            | `Secure` |
| ------------------------------------- | ------------------------------- | -------- |
| Local HTTP development and HTTP tests | `taskimum.session_token`        | `false`  |
| HTTPS, including production           | `__Host-taskimum.session_token` | `true`   |

Set `HttpOnly`, explicit `SameSite=Lax` and `Path=/`. Omit `Domain` and `Partitioned`. The
[`__Host-` prefix](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#cookie_prefixes)
requires host-only scope, the root path and secure transport. Use the unsigned
[opaque token](#session-token-storage) without a signing secret.

Validate the incoming `Cookie` header independently at both entry points. Use existing platform APIs
without adding a dependency, shared service or infrastructure.

1. In
   [Next.js Proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy#execution-order)
   (`apps/web/src/proxy.ts`), inspect `request.headers.get("cookie")` before using parsed cookie
   APIs or forwarding a request. Parsed cookies can hide duplicates. Match every authentication
   entry point, including Route Handlers and every page hosting a Server Action. Excluding a page
   also excludes its actions.
2. In Fastify, inspect the incoming header before cookie parsing, session lookup or any other
   authentication-related database operation. Fastify owns session authentication.

At both points, ignore unrelated cookie names. Reject repeated occurrences of the session cookie
even when the values match, regardless of
[order](https://www.rfc-editor.org/rfc/rfc6265.html#section-4.2.2). For a single occurrence, enforce
the [canonical token format](#session-token-storage) before decoding. Never include cookie values in
diagnostics or error responses. Reject invalid credentials before forwarding. An explicit sign-out
POST may still trigger [local cleanup](#sign-out) after independent origin and CSRF checks.

Use [`cookie.stringifySetCookie()`](https://github.com/jshttp/cookie) in Fastify. Use
[Next.js cookie APIs](https://nextjs.org/docs/app/api-reference/functions/cookies) for browser
writes and
[`Headers.getSetCookie()`](https://developer.mozilla.org/en-US/docs/Web/API/Headers/getSetCookie) on
the server to preserve separate upstream headers.

Use the same definitions for issuance, renewal, recovery and removal. For sign-in, replacement,
renewal and cookie-only recovery, set
[`Expires`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#expiresdate)
to the confirmed effective deadline rounded down to whole seconds. Omit `Max-Age` except for removal
with `Max-Age=0` and matching scope. Enforce the server deadline independently of browser clock
compensation. Follow [CSRF protection](#csrf-protection) before changing cookies.

## Rate limiting

Enable [Fastify rate limiting](https://github.com/fastify/fastify-rate-limit) for the general API.
Enforce [OTP limits](#otp-rate-limits) separately. Return HTTP 429 with `Retry-After` when a limit
is exceeded.

- Use the verified user ID where appropriate for authenticated requests. Give each MCP agent
  connection a separate limit.
- For the private API, set `global: true`, `max: 1_000` and `timeWindow: 60_000` ms. The
  [default key generator](https://github.com/fastify/fastify-rate-limit#options) groups
  [client IPs](#client-ip-handling) by IPv4 address or IPv6 `/64` subnet. IPv4-mapped IPv6 addresses
  share the corresponding IPv4 counter.
- Count unmatched requests and malformed URLs against the same limit. Exempt only the two
  [internal health probes](03-architecture.md#health-and-readiness).
- Requests from Next.js can share one general API counter. The internal authentication header does
  not change this key. Reassess general API key selection and limits before deployment.
- Start with in-memory counters for the general API on a single Fastify instance. Revisit shared
  storage before scaling out. Use [PostgreSQL coordination](03-architecture.md#otp-coordination) for
  OTP limits from the start.

## Cross-origin access

Route browser requests through Next.js. Keep
[CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) disabled on Fastify initially
and omit `@fastify/cors`. Avoid wildcard origins. Use the
[configured trusted origin](04-configuration.md#authentication-configuration) for each environment.
Require CSRF protection, authentication and authorization independently of CORS.

## CSRF protection

Validate browser mutations before authentication changes, OTP delivery, database writes or cookie
changes, including fallback removal. Cover sign-in, issuance and resend, verification, registration,
session renewal, cookie recovery, sign-out and authenticated mutations. Keep all safe HTTP methods
free of application and authentication state changes.

1. Next.js must require one well-formed, unambiguous `Origin` equal to the validated
   `new URL(APP_URL).origin`, including scheme, hostname and port. Reject missing, null, duplicate
   or mismatched values. Never derive trust from incoming host or forwarding headers.
2. When
   [`Sec-Fetch-Site`](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#fetch-metadata-headers)
   is present, accept only `same-origin`. Reject `same-site`, `cross-site`, `none` and unexpected
   values. A missing header still requires the exact origin check.
3. Preserve the original validated browser origin when forwarding to Fastify. Discard untrusted
   forwarding overrides. Never substitute a configured origin for missing browser evidence. Fastify
   must independently validate the original origin for browser mutations.
4. Keep
   [Server Action protections](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions#allowedorigins)
   with no additional allowed origins. They skip the host comparison for missing origins. Require
   JSON and a dedicated custom request header on the
   [renewal Route Handler](03-architecture.md#browser-session-renewal) for both modes.

Keep CORS disabled. This same-origin policy requires no separate CSRF token system or dependency.
Enforce authentication and authorization independently.

## Network isolation

In production, expose the application over HTTPS through a
[reverse proxy](https://nextjs.org/docs/app/guides/self-hosting) or equivalent managed service.
Route public traffic through Next.js. Keep the Next.js, Fastify and PostgreSQL ports private.
Restrict [health checks](03-architecture.md#health-and-readiness) and
[build identification](03-architecture.md#build-identification) to trusted internal systems. Verify
[client IP handling](#client-ip-handling) across the full proxy chain.

## Client IP handling

Keep [Fastify `trustProxy: false`](https://fastify.dev/docs/latest/Reference/Server/#trustproxy).
Use `X-Taskimum-Client-IP` for PostgreSQL-backed browser authentication accounting.

- In production, the reverse proxy strips all client-supplied copies and sets one independently
  verified address. Next.js validates it and explicitly builds the outgoing header. Fastify
  revalidates it and accepts it only on the approved Next.js path. Require network isolation that
  restricts both hops to their intended senders. A private port alone cannot identify the sender.
- Reject duplicates, lists, ports, IPv6 zone identifiers and malformed or ambiguous values. Never
  fall back to
  [`X-Forwarded-For`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Forwarded-For),
  `X-Real-IP` or the Next.js socket address. Without a verified address, return HTTP 503 for
  IP-dependent operations before issuance or accounting writes.
- Select local behavior through validated environment configuration only, including Playwright
  production builds. In local development and tests, ignore incoming forwarding headers and use
  `127.0.0.1`. Never select this mode from request headers or hostnames. Keep owner CLI accounting
  independent of browser IPs.

Use trusted client addresses for abuse protection. Store the full sign-in IP when available in the
[session](03-architecture.md#sessions) for its lifetime. Remove it with the session on sign-out,
revocation or expired-session cleanup. Keep addresses and forwarding headers out of routine logs and
diagnostics. Do not use external IP geolocation services.

## User-agent privacy

For sessions and security events, treat the incoming `User-Agent` as untrusted. Retain only the
browser family and operating system family for the lifetime of each record. Never persist raw
headers in records, logs or telemetry. Exclude versions, build numbers, device models and
fingerprints. Never use these labels for authentication or authorization.

## Security events

Maintain a restricted [security event log](03-architecture.md#security-events) for incident
investigation. Record every successful sign-in and each incorrect code checked within the
authentication limits. Record the first rate-limited sign-in per [trusted IP](#client-ip-handling),
then suppress duplicate blocked sign-in events for 15 minutes from that first event. Suppression
affects logging only. Exclude ordinary requests, session refreshes and task activity.

Keep suppression entries only in a size-limited in-memory cache. Expire each entry at the end of its
suppression window and automatically remove expired entries even if the IP never returns. Restarting
the backend clears the cache. No database persistence or daily cleanup job is needed for these
entries.

Use the server-verified `user_id` for successful sign-ins and actions by authenticated users,
including failed actions. For ordinary failed or blocked sign-ins, keep `user_id = NULL` even for a
registered email. Never infer identity from a submitted email or client-supplied ID.

For [reauthentication](#otp-reauthentication), attribute incorrect codes and rate-limited code
requests or confirmations to the initiating user only after verifying the session cookie and
matching the expected session ID. Keep any events recorded before that check anonymous. Ordinary
sign-in and reauthentication share the same per-IP suppression window for blocked events.

Leave the ID null whenever identity is unavailable. Exclude names and email addresses from event
metadata. Record the full trusted IP for each event when available. Omit it when unavailable,
including local CLI operations. Never record tokens, cookies, OTPs, recovery codes or unnecessary
personal data. Only [scheduled cleanup](#scheduled-cleanup) may delete events through the backend,
and only after their retention cutoff.

Require a valid session for [personal security activity](07-ui-ux.md#personal-security-activity).
Viewing activity requires no additional OTP. Return only events whose `user_id` matches the
authenticated user and whose retention period has not expired, even when cleanup is overdue. Exclude
unattributed events. Application ownership and workspace administration grant no additional access.
Never return internal identifiers, request IDs or raw event metadata in this view.

The [cleanup job](#scheduled-cleanup) applies
[`SECURITY_EVENT_RETENTION_DAYS`](04-configuration.md#api-variables-from-planning) to events and
their IPs from the event time, independently of sign-out or session deletion. Document collection,
purpose, access, cleanup timing and
[backup retention](10-development-workflow.md#hosting-and-recovery-direction) in the MVP privacy
notice. Review applicable legal and privacy requirements before public deployment.

### Security event types and outcomes

Use stable lowercase `snake_case` values for `event_type` and `outcome`. Accept only the values
listed here. Translate descriptions in the frontend. Extend the list when introducing new
security-sensitive features.

| `event_type`                | Action                         |
| --------------------------- | ------------------------------ |
| `sign_in`                   | Sign-in attempt                |
| `sign_out`                  | Sign out                       |
| `sign_out_all`              | Sign out everywhere            |
| `session_revoke`            | Revoke an individual session   |
| `account_register`          | Account registration           |
| `email_change`              | Email address change           |
| `account_recovery`          | Account recovery               |
| `owner_recovery`            | Application owner CLI recovery |
| `recovery_codes_regenerate` | Code regeneration or repair    |
| `registration_mode_change`  | Registration settings change   |

- `success` means the operation completed.
- `failure` means the operation failed, for example because the one-time code was incorrect.
- `blocked` means a security restriction prevented the operation, for example because the request
  exceeded a rate limit.
- `unconfirmed` means server-side revocation could not be established. Allow it only for
  [`sign_out`](#sign-out).

For other [unresolved operations](03-architecture.md#interrupted-authentication), emit a sanitized
[operational warning](10-development-workflow.md#logging). Never infer success or failure or trigger
notifications from ambiguous evidence. Omit unknown outcomes from warnings. Logging failures must
preserve established authentication results. The MVP accepts possible event and notification gaps
after interruptions.

### Sign-out event persistence

Use the original server-verified user ID when available and SQL `NULL` otherwise. Keep sign-out
metadata SQL `NULL`. Attempt to record the established outcome within the remaining request budget.
Never delay cookie removal, change the revocation result or automatically replay an uncertain event
insert. A logging failure cannot turn confirmed revocation into `unconfirmed`.

If persistence fails or cannot be attempted, emit a sanitized
[operational warning](10-development-workflow.md#logging). Include only a stable warning identifier,
request ID, security event type, established outcome and sanitized failure classification. Exclude
raw errors, SQL, parameters, email addresses, tokens and cookies. The MVP accepts gaps in persistent
history during outages without a separate queue or storage system. Test
[logging failures](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

## Scheduled cleanup

Enforce
[session expiration on the server](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
immediately, independently of cleanup. Reject expired verification codes and exclude expired
[personal activity](03-architecture.md#personal-security-activity) even when their rows remain.

On Windows and Raspberry Pi, each API instance runs cleanup after
[successful startup](03-architecture.md#backend-startup-and-shutdown) and every 24 hours thereafter
using a native [Node.js timer](https://nodejs.org/api/timers.html) (`86_400_000` ms). Staggered
starts can produce several sequential runs in one day. Late timers, downtime and failures can delay
physical deletion beyond 24 hours.

Skip a tick if cleanup is already running locally. Run all set-based cleanup statements in one
[Read Committed transaction](https://www.postgresql.org/docs/19/transaction-iso.html#XACT-READ-COMMITTED)
on one connection from the [shared pool](04-configuration.md#postgresql-pool). Apply the
[cleanup timeouts](04-configuration.md#cleanup-timeouts). Acquire
[`pg_try_advisory_xact_lock(1, 2)`](https://www.postgresql.org/docs/19/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS)
before cleanup. If unavailable, skip the run without waiting. Commit once after all work succeeds.
On failure, roll back the whole run, log a sanitized error and retry only at the next scheduled run.
[Commit or rollback releases the lock](https://www.postgresql.org/docs/19/explicit-locking.html#ADVISORY-LOCKS).

Use PostgreSQL time for eligibility. Follow the
[identity lock order](03-architecture.md#identity-lock-order).

- **OTP accounting** — Lock and recheck [accounting rows](03-architecture.md#otp-coordination).
  Prune expired entries under the [rolling limits](#otp-rate-limits). Preserve each active counter
  and cooldown. After locking, clear both registration fields only when
  `registration_expires_at <= clock_timestamp()`. Preserve an unexpired pair and its row even when
  the verification is gone and both histories are empty. Delete the row only when both histories are
  empty and both registration fields are null.
- **Verifications** — Use [OTP expiry](03-architecture.md#verifications) for registration, sign-in
  and reauthentication. For email changes and both recovery flows, retain the row until the original
  authorization deadline to support an authorized resend. Retention never extends code validity.
  Delete successfully consumed records immediately in the consumption transaction.
- **Sessions** — Delete sessions at [either expiry limit](#session-lifetime-and-renewal).
- **Security events** — Delete events at or beyond the
  [retention cutoff](03-architecture.md#security-events). Keep the existing
  [runtime grants](04-configuration.md#postgresql-roles) and avoid explicit event row locks.

## Security headers

Use [Next.js headers()](https://nextjs.org/docs/app/api-reference/config/next-config-js/headers) in
`apps/web/next.config.ts`.

| Header                    | Value                                      |
| ------------------------- | ------------------------------------------ |
| `X-Content-Type-Options`  | `nosniff`                                  |
| `X-Frame-Options`         | `DENY`                                     |
| `Referrer-Policy`         | `strict-origin-when-cross-origin`          |
| `Permissions-Policy`      | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy` | `frame-ancestors 'none'`                   |

Keep the framing restriction enforced when expanding CSP. Configure HSTS during HTTPS deployment.

### Content Security Policy

Use [Next.js nonce-based CSP](https://nextjs.org/docs/app/guides/content-security-policy) for
authenticated pages. Generate a fresh unpredictable nonce for every request and render the HTML
dynamically. Never reuse nonce-bearing HTML across requests. Static assets can still be cached.

| Directive                                                           | Initial policy                                            |
| ------------------------------------------------------------------- | --------------------------------------------------------- |
| `default-src`, `font-src`, `connect-src`, `base-uri`, `form-action` | `'self'`                                                  |
| `script-src`                                                        | `'nonce-<per-request-value>' 'strict-dynamic'`            |
| `img-src`                                                           | `'self' data: blob:`                                      |
| `frame-ancestors`                                                   | `'none'`                                                  |
| `style-src`                                                         | Determine through Next.js and Astryx compatibility checks |

Keep development and production policies separate. Test the expanded policy in Report-Only mode
while enforcing the framing restriction. Verify authentication, external integrations, Astryx and
Lexical. Justify any added origin or relaxed restriction. Enforce the validated policy before
production.

Revisit CSP during the [skills review](11-ai-agents.md#development-skills). Measure authenticated
page performance on the Raspberry Pi before production deployment decisions.

## Account lifecycle

Use email OTP for sign-in and recovery. Add optional passkeys and GitHub sign-in at M8. Validate
provider and library behavior before linking identities. No passwords or magic links. Support
multiple named passkeys per account with add and remove controls. List and revoke sessions, sign out
locally or everywhere.

Allow automatic linking only for trusted, verified matching emails. Otherwise require explicit
verification or linking. Validate provider trust and email verification semantics before enabling
it.

### OAuth token storage

For GitHub sign-in, request the minimum permissions required for authentication. Retain the provider
identity for repeat sign-ins and avoid persisting provider tokens unless required. Encrypt any
tokens that must be retained and verify coverage before persistence. Check the
[permissions actually granted](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps).
Never use expired tokens for authentication or authorization. Keep provider tokens out of
application responses, logs and frontend configuration.

### Verification identifiers

Only the authentication system may create or modify verification records. Keep them out of general
application APIs. Let PostgreSQL assign verification IDs. Reject client-supplied primary keys. Treat
verification IDs as sensitive and exclude them from logs and public responses. Never log
identifiers, digests or codes. Protect stored values according to the verification flow. Enforce
single use of [email codes](#email-verification-codes) and reject expired codes immediately.

Hash the UTF-8 bytes of each compact, fixed-order `JSON.stringify` array with SHA-256. Use
[normalized addresses](#email-normalization) and distinct format tags.

- `identifier` — Encode the digest of
  `["taskimum.verification-identifier.v1", purpose, destination]` as lowercase hexadecimal. Use the
  shared `sign-in` purpose for both registration and sign-in kinds.
- `address_change_digest` — Store the raw digest of
  `["taskimum.address-change.v1", originalAddress, proposedAddress]` in that order. Reconstruct and
  verify the expected binding on the server.

These hashes offer limited protection for predictable addresses. Exclude verification IDs,
identifiers and digests from diagnostics, browser responses and security event metadata.

### Email verification codes

Apply the same settings across all API processes.

| Setting         | Requirement                                                                            |
| --------------- | -------------------------------------------------------------------------------------- |
| Code            | Exactly six ASCII digits as a string, preserving leading zeros                         |
| Lifetime        | 300 seconds from issuance, capped by any [identity change deadline](#identity-changes) |
| Failed attempts | Invalidate after three incorrect attempts per code                                     |
| Storage         | Full 32-byte HMAC-SHA-256 digest only                                                  |
| Resend          | Replace the verification on each accepted resend                                       |

Generate each code with
[`crypto.randomInt(0, 1_000_000)`](https://nodejs.org/api/crypto.html#cryptorandomintmin-max-callback)
and left-pad with zeros. Reject non-string input, whitespace, signs, non-ASCII digits and incorrect
lengths. Use Node.js built-ins without another dependency. Keep the generated code in memory only
for verification record creation and initial delivery. Send it only after confirmed persistence.
Never log codes, digests, keys or message contents. Follow the
[OTP secret requirements](04-configuration.md#otp-secret-rotation).

For every supported OTP flow, including [reauthentication](#otp-reauthentication), set the stored
deadline from PostgreSQL time at issuance. During consumption check the actual consumed record in
the same transaction after lock waits. Reject at
[`clock_timestamp() >= expires_at`](https://www.postgresql.org/docs/19/functions-datetime.html)
regardless of cleanup. API clock differences must never change validity.

Preserve the original deadline during incorrect attempts, rejected resends and delayed delivery. A
rejected resend leaves the code intact. Only the current verification for a normalized address and
purpose may succeed, once. Consume it permanently on success.

Enforce the [cooldown](#otp-rate-limits) across all API processes before issuance. Accept at most
one issuance per address during the cooldown. Never automatically replay uncertain issuance.

When replacing a verification with its digest and original context still available, check the
candidate against that previous context within the coordinated replacement. Generate a different
code if it matches. Roll back failed replacements so the previous valid code and deadline survive.
Keep no extra history after consumption or cleanup.

### OTP verification input

For sign-in and registration use
[HMAC-SHA-256](https://nodejs.org/api/crypto.html#cryptocreatehmacalgorithm-key-options) over the
UTF-8 bytes of one fixed-order JSON array serialized with `JSON.stringify` without whitespace or a
byte order mark. Use these fields in order.

| Position | Value                                                                                        |
| -------- | -------------------------------------------------------------------------------------------- |
| 1        | Format tag `"taskimum.email-otp.v1"`                                                         |
| 2        | Fresh [verification UUID](03-architecture.md#verifications)                                  |
| 3        | Server-selected purpose                                                                      |
| 4        | [Protected identifier](#verification-identifiers) for the normalized destination and purpose |
| 5        | Explicit context `"registration"` or `"existing-user"`                                       |
| 6        | Original user UUID                                                                           |
| 7        | Original `auth_version` as an unsigned decimal string without leading zeros, except `"0"`    |
| 8        | Six-digit code string                                                                        |

Use lowercase hyphenated UUID strings. Use JSON `null` for both account fields on registration.
Require both for existing users. Never omit a position or convert a PostgreSQL `BIGINT` through a
JavaScript `number`. Reconstruct the trusted issuance context during verification and preserve the
[original identity and version](03-architecture.md#session-creation-and-account-wide-revocation).

Use `sign-in` for registration, ordinary sign-in and [reauthentication](#otp-reauthentication). Use
`email-change-current`, `email-change-new`, `account-recovery` and `owner-recovery` separately. Keep
[long-lived recovery codes](#regular-user-recovery) independent.

For [identity changes](#identity-changes), use the same canonical HMAC encoding. Set position 1 to
`"taskimum.identity-otp.v1"`, keep positions 2–8 with context `"existing-user"` and append the
following four values. Reject incompatible purposes and contexts.

| Position | Value                                                                    |
| -------- | ------------------------------------------------------------------------ |
| 9        | Address change digest as lowercase hexadecimal                           |
| 10       | Initiating session UUID or JSON `null`                                   |
| 11       | Original recovery code record UUID or JSON `null`                        |
| 12       | Original authorization deadline as a decimal string of Unix microseconds |

Use PostgreSQL's numeric
[`EXTRACT(EPOCH FROM authorization_expires_at)`](https://www.postgresql.org/docs/19/functions-datetime.html)
multiplied by 1,000,000 exactly. Serialize the integral result as decimal text in PostgreSQL. Use
[Drizzle string mode](https://orm.drizzle.team/docs/column-types/pg#timestamp) where needed. Avoid
JavaScript `Date`, floating-point arithmetic and implicit conversions throughout the authenticated
deadline round trip.

Reject malformed stored digests safely. Compare equal-length 32-byte values with
[`crypto.timingSafeEqual()`](https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b). Keep
authentication errors generic and review timing of the entire flow.

### OTP rate limits

Expose only the authentication paths and purposes required by enabled flows. Block password
creation, password sign-in and reset paths.

Enforce these [limits](03-architecture.md#otp-coordination) across all server entry points. Count
initial requests and resends together. Use [normalized email addresses](#email-normalization) and
[verified client IPs](#client-ip-handling) for browser traffic. For owner recovery use the shared
installation scope in place of an IP across all CLI invocations. Keep destination address and
per-code limits in every flow.

Enforce these rolling 15-minute maxima in the service and as
[database array limits](03-architecture.md#otp-coordination). Zero requires an empty history. Count
individual canonical IPv4 and IPv6 addresses. Normalize IPv4-mapped IPv6 to IPv4. IPv6 privacy
addresses can rotate within a prefix. Retain independent email address limits and reassess IPv6
`/64` grouping under [DEF-027](deferred-decisions.md#deferred-decisions).

| Scope            | Identifier subject                                     | Requests | Failures |
| ---------------- | ------------------------------------------------------ | -------: | -------: |
| `email`          | Normalized destination email                           |        5 |       10 |
| `ip`             | Canonical trusted client IP                            |       20 |        0 |
| `recovery_email` | Normalized original email for saved code submissions   |       10 |        0 |
| `recovery_ip`    | Canonical trusted client IP for saved code submissions |       20 |        0 |
| `owner_cli`      | Literal `"installation"`                               |        5 |       10 |

Keep saved code accounting separate from ordinary sign-in. Count each admitted, well-formed initial
and final submission independently against both recovery limits, regardless of account existence or
outcome. Apply normal OTP limits to replacement-address operations.

Share address budgets across purposes, codes, registration modes, sign-in and reauthentication.
Never reset them on replacement, consumption, restart or key rotation. Use exact rolling windows.
Filter and calculate in PostgreSQL to preserve
[microsecond precision](https://www.postgresql.org/docs/19/datatype-datetime.html). Discard entries
aged 15 minutes or more. Count equal timestamps separately. Compute windows independently of array
order. Measure the 60-second address cooldown from the latest accepted email request. When blocked,
charge nothing and return HTTP 429 with `Retry-After` set to the longest applicable wait rounded up
to whole seconds. Never permanently lock an account.

- Charge accepted email requests to the destination and the applicable IP or CLI scope. Apply
  identical accounting, cooldown rules, public responses and throttling when suppressing delivery to
  unknown accounts.
- Count an incorrect code against both the active code and address in the same transaction. Exhaust
  the code on the third error. Missing, expired and exhausted codes count against the address
  without a per-code charge. Also charge every such CLI failure to the installation limit. Give the
  same generic rejection for these failures.
- Reject malformed input before OTP processing. General [API limits](#rate-limiting) still apply.
  Fail closed on database errors without reporting a confirmed incorrect code.

### Email normalization

For registration, sign-in, recovery, email changes and initial owner setup, trim surrounding
whitespace and lowercase the entire address before validation and lookup. Limit the normalized
address to [254 bytes](https://www.rfc-editor.org/rfc/rfc5321.html#section-4.5.3.1.3) and the part
before `@` to [64 bytes](https://www.rfc-editor.org/rfc/rfc5321.html#section-4.5.3.1). Count UTF-8
bytes. Use the narrower default [Zod `z.email()` syntax](https://zod.dev/api#emails) for the MVP
without a separate minimum length. Store the normalized address and enforce
[uniqueness and lowercase storage](03-architecture.md#users) in PostgreSQL. Preserve dots and plus
tags. Do not apply provider-specific rules.

### Identity changes

For ordinary email changes, regular recovery and owner recovery, require explicit confirmation of
the exact normalized replacement address. Reject unchanged or occupied addresses. Preserve the
original account UUID, authentication version, purpose and [OTP bindings](#otp-verification-input)
in trusted [verification records](03-architecture.md#verifications) across requests. Use no extra
workflow table or browser authorization credential. Never reconstruct prior authorization from
browser fields alone.

At the start of each
[authorization sequence](https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html),
use PostgreSQL time to set a 15-minute deadline. For ordinary changes also cap authorization at the
earliest of the initiating session's [freshness deadline](#recent-authentication) and
[rolling and absolute expiration](#session-lifetime-and-renewal). Each OTP expires at the earlier of
five minutes after issuance and the original authorization deadline. Preserve that deadline in
trusted server context across verification replacement, independent consumption, step changes and
resends. Lock waits and interrupted handoffs never extend it. Recheck after final locks and reject
at `clock_timestamp() >= authorization_expires_at`, including CLI confirmation. Require all initial
proofs again for a new sequence.

Consume each email OTP independently. Issue the next step only after confirmed proof. Restart if
continuity is lost, including interruption between consumption and the next issuance.

Apply the [shared account update](03-architecture.md#account-email-update). After confirmed commit,
remove the affected browser's session cookie when applicable and require fresh sign-in. Record the
appropriate [security event](#security-event-types-and-outcomes). Send each
[notification](https://pages.nist.gov/800-63-4/sp800-63b.html#account-recovery-notification)
independently outside the transaction. Delivery failures leave the change in effect and produce only
sanitized operational warnings. Missing notifications cannot establish rollback. Follow
[interruption guidance](07-ui-ux.md#recovery-completion) when the outcome is unknown.

### Regular user recovery

During authenticated regular account setup, generate 10 independent single-use
[recovery codes](https://pages.nist.gov/800-63-4/sp800-63b.html#saved-recovery-codes) without
automatic expiration. Use
[`crypto.randomBytes(16)`](https://nodejs.org/api/crypto.html#cryptorandombytessize-callback) per
code for 128 bits of entropy. Display uppercase hexadecimal in eight groups of four separated by
ASCII hyphens. Preserve leading zeros. Accept exactly that grouping or 32 ungrouped ASCII
hexadecimal characters, case-insensitively. Reject whitespace and non-ASCII input before
[decoding](https://nodejs.org/api/buffer.html#buffers-and-character-encodings) to prevent silent
truncation.

For each [verifier](03-architecture.md#recovery-codes), store SHA-256 of these concatenated bytes in
order using Node.js built-ins without another secret or dependency.

1. ASCII `taskimum.recovery-code.v1` followed by one zero byte.
2. The lowercase hyphenated user UUID in ASCII followed by one zero byte.
3. The original 16 random bytes.

Apply [limits](#otp-rate-limits) before lookup by normalized original email. Compare all 10
fixed-length digests using `crypto.timingSafeEqual()` without early exit. Use synthetic digests for
unavailable accounts, owners and missing or inconsistent sets. Fail closed unless the complete set
is valid and exactly one code matches. Keep failures generic and review end-to-end timing under
[OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
Administrators cannot retrieve codes. Log recovery events without credentials.

Enforce the [recovery code contracts](03-architecture.md#recovery-code-contracts) in Fastify.
Require explicit [user action](07-ui-ux.md#recovery-code-setup) and
[recent authentication](#recent-authentication) for initial issuance, manual regeneration and
repair. A fresh session needs no additional OTP.

For manual regeneration and repair, preserve all sessions and `auth_version`. Record
[`recovery_codes_regenerate`](#security-event-types-and-outcomes) with
[SQL `NULL` metadata](03-architecture.md#security-events). If needed, distinguish repair only
through a separate sanitized operational event identifier. Use a sanitized operational warning for
an unresolved outcome. Notify the current address only after confirmed replacement. Notification or
logging failure cannot undo the change.

For regular users, atomically replace the entire set with 10 new codes on manual regeneration,
repair, ordinary email change or successful recovery. Exclude the owner from regular code setup,
regeneration, repair and regular recovery. Owner email changes and owner recovery invalidate any
outstanding codes without issuing regular codes. Sign-out everywhere and ordinary reauthentication
preserve codes.

Recovery after loss of email access requires no session. Validate the original regular account,
saved code and proposed address before issuing the `account-recovery` OTP. Preliminary eligibility
never consumes a saved code. At [final confirmation](07-ui-ux.md#recovery-completion), require the
replacement OTP and re-entry of the same saved code. Charge both saved-code submissions
[independently](#otp-rate-limits). Revalidate the complete set, original immutable code record and
[authorization context](#identity-changes) under lock. Consume the saved code only when the
[account update](03-architecture.md#account-email-update) commits. Notify both addresses. Owners
must use [owner recovery](#application-owner-recovery).

Persist only protected verifiers. Release each set once through an explicitly allowlisted
`Cache-Control: no-store` response after confirmed outer commit. Release application references to
plaintext as soon as practical without promising memory erasure. Exclude codes from logs, security
events, URLs, notifications, caches and diagnostic artifacts. A lost response leaves a committed set
in effect. Never retrieve or redisplay it. Require deliberate authorized regeneration if lost. Use
the [completion screen](07-ui-ux.md#recovery-completion) after email changes and recovery. Never
sign the user in automatically.

If a regular user loses both email access and all recovery codes, the MVP offers no administrator
override, security questions or verification through personal information. The user may create a
separate account if [registration](#registration) permits it. This grants no access to the original
account or its data.

### Recovery code repair

Use the dedicated [repair endpoint](03-architecture.md#recovery-code-contracts). After acquiring the
[required locks](03-architecture.md#identity-lock-order), independently require all of the following
before replacing any records.

- Confirm a regular user with a verified account email. Reject the owner and fail closed if
  application ownership information is missing or inconsistent.
- Validate the initiating session, match `expectedSessionId`, require authentication less than 900
  seconds old and verify explicit confirmation for that session. After reauthentication require a
  new confirmation.
- Verify an [inconsistent set](03-architecture.md#recovery-codes). Reject an unissued, complete or
  unknown set. No surviving code from an inconsistent set can authorize account recovery.

A fresh session suffices even after loss of email access. Otherwise require ordinary sign-in or
reauthentication using the current verified address. Without either proof, repair is unavailable.
Never use repair to change an address or recover the owner. Apply the same
[replacement and one-time display rules](#regular-user-recovery) as manual regeneration. On an
uncertain result, withhold codes and check current status before any new deliberate action.

### Email changes

For regular users and the owner, require the same valid, [fresh session](#recent-authentication)
throughout. Validate the proposed address. Complete any required reauthentication before starting
the change. Verify the current address first and the proposed new address second with distinct OTPs.
Keep all three OTPs separate when reauthentication is needed. Restart if the session expires, loses
freshness, is revoked or is replaced. Follow the [identity change rules](#identity-changes) and
notify the previous address. An owner who loses access to the current address must use
[server-side recovery](#application-owner-recovery).

## Application administration

The MVP supports one application owner per installation. All other accounts are regular users.
Application ownership grants no automatic access to private workspace or project data. Workspace
ownership grants no application administration rights.

Require a valid session for the application owner and completed onboarding. Check access to all
[administration pages](07-ui-ux.md#settings-and-administration) in
[Next.js](https://nextjs.org/docs/app/guides/authentication) and independently authorize
[every administrative request](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html#validate-the-permissions-on-every-request)
in Fastify. Deny anonymous visitors, other users and external agents. Keep the internal `/version`
endpoint private. Never proxy it directly to the browser.

### Owner account protection

Enforce these rules in the backend, including direct API requests. In the MVP, reject deletion or
disabling of the sole application owner account, removal of its administrative privileges and
ownership transfers. Allow profile edits, verified email changes, signing out of all sessions and
[server-side recovery](#application-owner-recovery). These actions preserve ownership.

### Initial application owner

In development and production, finish initialization before accepting requests. Use one Read
Committed transaction with the five-second lock timeout. Reserve
[`pg_advisory_xact_lock(1, 1)`](https://www.postgresql.org/docs/19/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS)
for setup. Its two-integer key space is separate from the single-key migration lock. After acquiring
it, recheck initialization in a separate SQL statement to see the latest committed state. Stop
startup on timeout, inconsistent state or failed setup. Never silently repair partial initialization
or promote an existing user.

- If no owner exists, stop startup with a clear error if `INITIAL_OWNER_EMAIL` is missing, invalid
  or belongs to an existing user. Even with registration disabled, atomically create the owner with
  the [initial name](07-ui-ux.md#display-name) and unverified email, the
  [personal workspace](06-product-requirements.md#workspaces-and-projects) and the
  [settings row](03-architecture.md#application-settings) with the initial mode. Create no session.
- If an owner exists, start normally when the variable is absent or matches the owner. Ignore a
  different value and log a warning without either email address. Never change ownership through
  this setting.

The first successful initialization establishes ownership. Apply the existing-owner rules to
concurrent starts that follow it. Never promote the first registrant. Require ordinary email OTP
sign-in. For the initial owner, revalidate the original account, email and version under the
[user lock](03-architecture.md#session-creation-and-account-wide-revocation). Commit
`email_verified = true`, the first session and both [sign-in timestamps](03-architecture.md#users)
(`last_login_at` and `users.updated_at`) atomically. On rollback, preserve the provisioned owner and
workspace for a fresh sign-in.

### Application owner recovery

For the MVP, restrict recovery to `pnpm admin:recover`. Require server operator authorization
independently of replacement-address verification. Provide no public ownership recovery endpoint,
master password or permanent recovery secret. The initial owner setting cannot recover access.

Resolve the original owner from PostgreSQL. Prompt for the replacement address, verify it with the
dedicated owner recovery OTP and require explicit operator confirmation before the deadline. Recheck
ownership in the [shared account update](03-architecture.md#account-email-update). Follow the
[identity change rules](#identity-changes) and notify the previous address.

## Registration

On first setup, save the mode from `INITIAL_REGISTRATION_MODE` or its default in PostgreSQL. After
setup, use the saved mode across restarts and deployments. Changing or removing the variable cannot
override it. Only the application owner can change the saved mode through `/admin/registration`. The
[owner-only PATCH](03-architecture.md#administration-contracts) accepts a proposed change. Fastify
reads the authoritative mode from PostgreSQL. Require
[recent authentication](#recent-authentication) on save and commit each change and its security
event [atomically](https://www.postgresql.org/docs/19/tutorial-transactions.html).

Apply saved changes immediately across all API instances, including for previously issued codes.
Never cache registration decisions or require a restart. Keep
[initial owner setup](#initial-application-owner) separate from public registration.

For public signup decisions, reject client-supplied modes. Read the current PostgreSQL mode for each
sign-in code request, resend and submission. Share [OTP rate limits](#otp-rate-limits) across API
processes and mode changes.

| Saved mode                         | Public registration                     |
| ---------------------------------- | --------------------------------------- |
| `open`                             | Allow only after the final locked check |
| `disabled`, missing or unavailable | Reject                                  |
| `invitation-only` from M8          | Require a separate valid invitation     |

Keep remote registration closed by default. Require
[explicit intent](03-architecture.md#sign-in-contracts). Sign-in never creates an account.
Registration never signs into an existing account. For each request and resend use the trusted
account lookup and current mode.

| Intent     | Address                | Open              | Disabled     |
| ---------- | ---------------------- | ----------------- | ------------ |
| `sign-in`  | Eligible existing user | Sign-in code      | Sign-in code |
| `sign-in`  | Unknown                | Suppress          | Suppress     |
| `register` | Existing user          | Suppress          | Suppress     |
| `register` | Unknown                | Registration code | Suppress     |

Include the [initial owner](#initial-application-owner) in existing accounts. Preserve the shared
`sign-in` purpose and digest. Select distinct static registration email subject and message wording
from the trusted verification kind. Use sign-in wording for ordinary sign-in and reauthentication.
Follow [suppressed issuance](03-architecture.md#otp-coordination) with equivalent accounting,
capacity, timing safeguards and
[generic responses](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#authentication-responses)
across intents. Never reveal account existence through requests or registration rejections.

Treat missing settings as disabled. If a settings lookup fails in isolation, keep existing-user
sign-in available and suppress registration only while identity and accounting remain reliable.
Never continue in an aborted transaction. If the lookup fails inside a transaction, require
[confirmed rollback of the isolated lookup](https://www.postgresql.org/docs/19/sql-rollback-to.html)
before continuing. Return 503 on transaction abort, lost connectivity or unreliable identity or
accounting. Never grant registration without a confirmed final eligibility check.

For [public registration](03-architecture.md#public-registration), read the singleton
[application settings](03-architecture.md#application-settings) row with
[`SELECT ... FOR SHARE`](https://www.postgresql.org/docs/19/explicit-locking.html#LOCKING-ROWS).
Only a locked `open` result permits signup, even if an earlier lookup found registration open. Hold
the lock until commit or rollback. Concurrent registrations can share the lock while a mode update
must wait.

If signup commits first, the account remains valid. If disabling registration commits first, reject
the signup. Reject new registration if the settings row is missing or unavailable. Roll back any
changes in a failed registration transaction.

If session creation fails after registration commits, preserve the user and personal workspace and
require a fresh sign-in.

See [agent permissions](11-ai-agents.md). Security parameters require a threat model and fresh
documentation checks.

| Development milestone                                                 | Security review focus                                                                           |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Foundation                                                            | Dependencies, configuration and trust boundaries                                                |
| Authentication                                                        | Sessions, OTP, cookies and account access                                                       |
| Projects, tasks and [documents](06-product-requirements.md#documents) | Authorization and data isolation, including direct document URLs and Markdown import and export |
| MCP                                                                   | OAuth, delegated permissions and prompt injection                                               |
| Rich-text documents                                                   | XSS and content handling                                                                        |
| GitHub integration                                                    | Credentials, webhooks and external data                                                         |
| Attachments                                                           | Upload security and object access                                                               |
| Collaboration                                                         | Cross-user access and workspace permissions                                                     |
| Public deployment                                                     | Complete deployment security review                                                             |
