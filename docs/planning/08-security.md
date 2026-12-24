# Security and authentication

## Security verification

Use [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) to
select checks relevant to each feature. Formal certification is outside scope. Consult the
[OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/),
[API Security Top 10](https://owasp.org/API-Security/),
[Better Auth security guidance](https://better-auth.com/docs/reference/security) and current
framework documentation.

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

| Area                    | Plan                                                                                                                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Security model          | Least privilege and deny by default                                                                                                                                                                                                                                |
| Authentication          | Self-host [Better Auth on Fastify](https://better-auth.com/docs/integrations/fastify). Enable only required plugins. Review [security advisories](https://github.com/better-auth/better-auth/security/advisories) before adoption and prioritize applicable fixes. |
| Authorization           | Backend business services                                                                                                                                                                                                                                          |
| Database security       | Restricted roles, scoped queries and constraints                                                                                                                                                                                                                   |
| RLS                     | Deferred, subject to future review                                                                                                                                                                                                                                 |
| Browser security        | Native security mechanisms                                                                                                                                                                                                                                         |
| Rich-text security      | Validate supported content types, links and document size on the server. Render content safely.                                                                                                                                                                    |
| MCP security            | Scoped, revocable delegated permissions                                                                                                                                                                                                                            |
| Rate limiting           | Fastify plugin                                                                                                                                                                                                                                                     |
| Infrastructure security | Shared services with project isolation                                                                                                                                                                                                                             |
| Dependency security     | Automated scanning and reviewed updates                                                                                                                                                                                                                            |
| Threat modeling         | Living Markdown document                                                                                                                                                                                                                                           |
| Security testing        | From the beginning                                                                                                                                                                                                                                                 |
| Security skills         | Investigate before implementation                                                                                                                                                                                                                                  |
| Custom cryptography     | None                                                                                                                                                                                                                                                               |

| Threat                             | Primary mitigation                               |
| ---------------------------------- | ------------------------------------------------ |
| Broken access control              | Resource-level authorization and scoped queries  |
| SQL injection                      | Parameterized Drizzle queries                    |
| Cross-site scripting (XSS)         | React escaping, safe rich-text rendering and CSP |
| Cross-site request forgery (CSRF)  | Cookie protections and request-origin validation |
| Authentication abuse               | Rate limiting and Better Auth safeguards         |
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

Provisionally enable
[Better Auth automatic renewal](https://better-auth.com/docs/concepts/session-management#session-expiration)
with `session.expiresIn: 60 * 60 * 24 * 7` and `session.updateAge: 60 * 60 * 24` in seconds. A
session lasts seven days from creation or the last renewal. Renew on eligible use once at least 24
hours have elapsed since creation or renewal.

Use the original [`sessions.created_at`](03-architecture.md#sessions) to calculate the provisional
30-day maximum. Preserve it across renewals. On every authenticated request, including Better Auth
endpoints, reject the session and require sign-in as soon as `expires_at` is reached or 30 days have
elapsed since creation, whichever comes first. Do not store a separate absolute expiry column.
Renewal never resets the [freshness window](#recent-authentication).

Cap renewed database and cookie expiration at the earlier of seven days from renewal and the
original 30-day deadline wherever supported. Always enforce the deadline independently on the
server. If Better Auth cannot align both safely, retain server enforcement and review the
integration before M1.

## Recent authentication

Set Better Auth
[`session.freshAge`](https://better-auth.com/docs/concepts/session-management#session-freshness) to
`60 * 15` seconds. At 15 minutes from session creation, require email OTP reauthentication before a
protected action. Activity and automatic renewal do not restart this window. Enforce the rule on the
server, including routes outside Better Auth’s freshness checks.

Require recent authentication for [email changes](#email-changes) in addition to verifying both
addresses, manual recovery code regeneration, adding or removing passkeys, linking or unlinking
GitHub, changing registration mode,
[permanent project deletion](06-product-requirements.md#permanent-project-deletion) and permanent
account deletion where permitted. Preserve [owner protections](#owner-account-protection). Creating
or editing tasks, changing the display name and signing out need no freshness check. Individual
project resources retain their existing confirmation and version safeguards without an extra OTP.

## Session navigation and privacy

Only accept [validated internal destinations](https://better-auth.com/docs/reference/security) for
sign-in redirects. Fall back to All projects for missing or invalid destinations. Never reveal
whether a private resource exists to an unauthorized caller. Enforce resource authorization
independently of redirect validation.

On session expiry, require sign-in and preserve only the validated internal destination. On
sign-out, clear private client state and prevent stale authenticated screens from appearing through
browser history or previously open tabs. Follow
[OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## Session token storage

Use Better Auth’s native [session storage](03-architecture.md#sessions) for the MVP without custom
token hashing. Restrict access to the database and backups because they contain sensitive tokens.
Never log tokens or authentication cookies. Exclude tokens from application responses unless the
authentication flow requires them. Revoke the current session on sign-out and all sessions on
account recovery.

## Session cookies

Set Better Auth `session.cookieCache.enabled: false` for the MVP. Validate sessions against
PostgreSQL so [cached session data](https://better-auth.com/docs/concepts/session-management) cannot
delay revocation.

Set `advanced.cookiePrefix: "taskimum"` and keep Better Auth’s native secure prefix. Expect
`taskimum.session_token` in local HTTP development and `__Secure-taskimum.session_token` in HTTPS
production. Pass the same prefix to any
[standalone cookie readers](https://github.com/better-auth/better-auth/blob/v1.7.31/packages/better-auth/src/cookies/index.ts#L557-L584).

For [Better Auth session cookies](https://better-auth.com/docs/concepts/cookies) in development and
production, set `httpOnly: true`, `sameSite: "lax"` and `path: "/"`. Use `secure: false` for local
HTTP development and `secure: true` in production. Omit `domain` and disable cross-subdomain sharing
(`advanced.crossSubDomainCookies.enabled: false`) to keep the session on the issuing host. Retain
[CSRF protection](#csrf-protection).

## Rate limiting

Enable [Fastify rate limiting](https://github.com/fastify/fastify-rate-limit) for the general API.
Coordinate authentication limits with
[Better Auth](https://www.better-auth.com/docs/concepts/rate-limit). Return HTTP 429 with
`Retry-After` when a limit is exceeded.

- Use the verified user ID where appropriate for authenticated requests. Give each MCP agent
  connection a separate limit.
- For the private API, set `global: true`, `max: 1_000` and `timeWindow: 60_000` ms. The
  [default key generator](https://github.com/fastify/fastify-rate-limit#options) groups
  [client IPs](#client-ip-handling) by IPv4 address or IPv6 `/64` subnet. IPv4-mapped IPv6 addresses
  share the corresponding IPv4 counter.
- Count unmatched requests and malformed URLs against the same limit. Exempt only the two
  [internal health probes](03-architecture.md#health-and-readiness).
- Reassess this provisional limit against measured traffic. Until the proxy chain is verified,
  requests from Next.js can share a single counter.
- Start with in-memory counters for a single Fastify instance. Revisit shared storage before scaling
  out.

## Cross-origin access

Route browser requests through Next.js. Keep
[CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) disabled on Fastify initially
and omit `@fastify/cors`. Avoid wildcard origins. Configure
[Better Auth trusted origins](https://better-auth.com/docs/reference/security) explicitly per
environment. Require CSRF protection, authentication and authorization independently of CORS.

## CSRF protection

Keep [Better Auth](https://better-auth.com/docs/reference/security) defaults
`disableCSRFCheck: false` and `disableOriginCheck: false`. Keep the built-in origin checks for
[Next.js Server Actions](https://nextjs.org/docs/app/guides/data-security).

Never change application data through `GET`. For custom endpoints that use session cookies and
change data, validate the request origin and add
[CSRF tokens](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
where needed. Start without an additional CSRF dependency. Before release, test that legitimate
requests succeed and forged cross-site requests cannot change data.

## Network isolation

In production, expose the application over HTTPS through a
[reverse proxy](https://nextjs.org/docs/app/guides/self-hosting) or equivalent managed service.
Route public traffic through Next.js. Keep the Next.js, Fastify and PostgreSQL ports private.
Restrict [health checks](03-architecture.md#health-and-readiness) and
[build identification](03-architecture.md#build-identification) to trusted internal systems. Verify
[client IP handling](#client-ip-handling) across the full proxy chain.

## Client IP handling

Keep Fastify `trustProxy: false` initially. Accept forwarded IPs only from verified infrastructure
that replaces or sanitizes client-supplied headers. Avoid logging IP addresses unless required for
security.

Keep Better Auth
[`advanced.ipAddress.disableIpTracking: false`](https://better-auth.com/docs/reference/options) to
preserve HTTP rate limiting. Use trusted client addresses for abuse protection. Store the full
sign-in IP when available in the [session](03-architecture.md#sessions) for its lifetime. Remove it
with the session on sign-out, revocation or expired-session cleanup. Keep IPs out of routine request
logs. Do not use external IP geolocation services.

At M1, configure [Better Auth IP detection](https://better-auth.com/docs/concepts/rate-limit)
explicitly. Test that forged headers cannot bypass limits and that Next.js does not collapse
distinct clients into one rate-limit bucket. Repeat these checks with the actual proxy chain before
deployment.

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
including failed actions. Record failed and blocked sign-ins with `user_id = NULL`, including
incorrect codes and rate-limited attempts. Leave the ID null whenever identity is unavailable. Never
infer identity from a submitted email or client-supplied ID. Exclude names and email addresses from
event metadata. Record the full trusted IP for each event when available. Omit it when unavailable,
including local CLI operations. Never record tokens, cookies, OTPs, recovery codes or unnecessary
personal data. Restrict personal activity views to the user's own attributable events. Workspace
administrators cannot view activity belonging to other users. Do not provide unrestricted log access
in the application owner UI. Only [scheduled cleanup](#scheduled-cleanup) may delete events through
the backend, and only after their retention cutoff.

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
| `recovery_codes_regenerate` | Recovery code regeneration     |
| `registration_mode_change`  | Registration settings change   |

- `success` means the operation completed.
- `failure` means the operation failed, for example because the one-time code was incorrect.
- `blocked` means a security restriction prevented the operation, for example because the request
  exceeded a rate limit.

## Scheduled cleanup

Enforce
[session expiration on the server](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
immediately, independently of cleanup. Reject expired verification codes even when their rows
remain.

For the MVP, provisionally run one maintenance job after successful
[server initialization](03-architecture.md#backend-startup-and-shutdown) and every 24 hours
thereafter. Prevent overlapping runs, including across API instances. Delete sessions that have
reached [either expiry limit](#session-lifetime-and-renewal), expired verification records and
security events past their retention cutoff. Preserve active sessions and unexpired records. Log
failures without sensitive data and retry on the next scheduled run. Physical deletion can lag the
cutoff by almost 24 hours under normal operation and longer after failures.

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

[Better Auth users and accounts](https://www.better-auth.com/docs/concepts/users-accounts). Validate
the exact provider and library behavior before linking identities.

Use Better Auth, email OTP for sign-in and recovery, optional passkeys and GitHub sign-in. No
passwords or magic links. Support multiple named passkeys per account with add and remove controls.
List and revoke sessions, sign out locally or everywhere.

Allow automatic linking only for trusted, verified matching emails. Otherwise require explicit
verification or linking. Validate provider trust and email verification semantics before enabling
it.

### OAuth token storage

For GitHub sign-in, request the minimum permissions required for authentication. Retain the provider
identity for repeat sign-ins and avoid persisting provider tokens unless required. Enable Better
Auth
[`account.encryptOAuthTokens: true`](https://better-auth.com/docs/reference/options#encryptoauthtokens)
for supported tokens. Verify encryption coverage before retaining any token. Check the
[permissions actually granted](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps).
Never use expired tokens for authentication or authorization. Keep provider tokens out of
application responses, logs and frontend configuration.

### Verification identifiers

Only the authentication system may create or modify verification records. Keep them out of general
application APIs. Never log identifiers, values or codes. Protect stored values according to the
verification flow. Enforce single use of [email codes](#email-verification-codes) and reject expired
codes immediately.

Provisionally set Better Auth
[`verification.storeIdentifier: "hashed"`](https://better-auth.com/docs/reference/options#verification)
for [verification records](03-architecture.md#verifications). Use native hashing of the complete
identifier, including any purpose prefix. Treat hashes as sensitive because predictable identifiers
may still be recognizable.

### Email verification codes

Set the [Better Auth email OTP plugin](https://better-auth.com/docs/plugins/email-otp) options
explicitly, including values matching library defaults.

| Option            | Value         | Behavior                                                                                                 |
| ----------------- | ------------- | -------------------------------------------------------------------------------------------------------- |
| `otpLength`       | `6`           | Six numeric digits                                                                                       |
| `expiresIn`       | `60 * 5`      | Five minutes from issuance                                                                               |
| `allowedAttempts` | `3`           | Invalidate the code after three failed attempts                                                          |
| `storeOTP`        | `"encrypted"` | Encrypt stored codes, pending security review                                                            |
| `resendStrategy`  | `"rotate"`    | Each resend invalidates the previous code for the same address and purpose, pending compatibility review |

### OTP rate limits

Expose only the authentication paths and purposes required by enabled flows. Block password
creation, sign-in and reset paths, including OTP plugin routes. Enforce the limits below in Fastify
across all entry points. [Better Auth HTTP limits](https://better-auth.com/docs/concepts/rate-limit)
do not cover server-side `auth.api` calls.

Enforce these provisional [rate limits](#rate-limiting) on the server. Count initial requests and
resends together. Use [normalized email addresses](#email-normalization) and
[verified client IPs](#client-ip-handling).

| Limit                                                 | Threshold         |
| ----------------------------------------------------- | ----------------- |
| Resend cooldown per address                           | 60 seconds        |
| Email requests per address                            | 5 per 15 minutes  |
| Email requests per IP                                 | 20 per 15 minutes |
| Failed verification attempts per address across codes | 10 per 15 minutes |

Keep the [per-code attempt limit](#email-verification-codes) independent. Issuing another code must
not reset the address-level failure count. Never permanently lock an account for exceeding these
limits.

### Email normalization

For registration, sign-in, recovery, email changes and initial owner setup, trim surrounding
whitespace and lowercase the entire address before validation and lookup. Limit the normalized
address to [254 bytes](https://www.rfc-editor.org/rfc/rfc5321.html#section-4.5.3.1.3) and the part
before `@` to [64 bytes](https://www.rfc-editor.org/rfc/rfc5321.html#section-4.5.3.1). Require valid
syntax without a separate minimum length. Store the normalized address and enforce
[uniqueness and lowercase storage](03-architecture.md#users) in PostgreSQL. Preserve dots and plus
tags. Do not apply provider-specific rules.

### Regular user recovery

During regular account setup, generate 10 single-use
[recovery codes](https://pages.nist.gov/800-63-4/sp800-63b.html) with no automatic expiration. Show
each set once with copy and download options. Never email recovery codes. Store only secure hashes.
Administrators cannot retrieve the codes. Rate-limit failed attempts and log recovery events without
recording codes.

Every replacement invalidates the entire previous set and generates 10 new codes. Notify the current
email address on manual regeneration.

If the user loses access to the current email, require a valid recovery code and verification of the
replacement address before changing the account email. On success, revoke all existing sessions,
replace the code set and notify both the previous and new email addresses. Show the
[recovery completion screen](07-ui-ux.md#recovery-completion) without signing the user in. Use the
separate [owner recovery process](#application-owner-recovery) for the application owner.

If a regular user loses both email access and all recovery codes, the MVP offers no administrator
override, security questions or verification through personal information. The user may create a
separate account if [registration](#registration) permits it. This grants no access to the original
account or its data.

### Email changes

For every user, including the application owner, configure the
[Better Auth email OTP plugin](https://better-auth.com/docs/plugins/email-otp) with
`changeEmail: { enabled: true, verifyCurrentEmail: true }`. After the user enters a new address,
verify the current address first and the new address second with separate one-time codes. Update the
address only after both checks succeed.

[Revoke all sessions](https://better-auth.com/docs/concepts/session-management), including the
current one, and require a fresh sign-in. Notify the previous address and record the change in the
security log. If the owner loses access to the current address, use
[server-side recovery](#application-owner-recovery).

## Application administration

The MVP supports one application owner per installation. All other accounts are regular users.
Application ownership grants no automatic access to private workspace or project data. Workspace
ownership grants no application administration rights.

For all [administration pages](07-ui-ux.md#settings-and-administration), verify owner access in
Next.js and independently authorize every administrative request in Fastify. Deny anonymous
visitors, other users and external agents. Keep the internal `/version` endpoint private. Never
proxy it directly to the browser.

### Owner account protection

Enforce these rules in the backend, including direct API requests. In the MVP, reject deletion or
disabling of the sole application owner account, removal of its administrative privileges and
ownership transfers. Allow profile edits, verified email changes, signing out of all sessions and
[server-side recovery](#application-owner-recovery). These actions preserve ownership.

### Initial application owner

In development and production, check PostgreSQL for an application owner before accepting requests.

- If no owner exists, stop startup with a clear error if `INITIAL_OWNER_EMAIL` is missing, invalid
  or belongs to an existing user. Otherwise create the owner even with registration disabled. Ensure
  concurrent starts create only one owner.
- If an owner exists, start normally when the variable is absent or matches the owner. Ignore a
  different value and log a warning without either email address. Never change ownership through
  this setting.

Never promote the first registrant. Require email OTP sign-in.

### Application owner recovery

For the MVP, allow authorized server operators to run `pnpm admin:recover`. Provide no public
ownership recovery endpoint, master password or permanent recovery secret. The initial owner setting
cannot recover access.

Prompt for a replacement email, reject addresses belonging to other accounts, verify the new address
by email OTP and require explicit confirmation. Update the existing owner account in place,
preserving its data and ownership.
[Invalidate existing sessions and outstanding recovery codes](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html),
notify the previous email address and record the recovery in the security log.

## Registration

On first setup, save the mode from `INITIAL_REGISTRATION_MODE` or its default in PostgreSQL. After
setup, use the saved mode across restarts and deployments. Changing or removing the variable cannot
override it. Only the application owner can change the saved mode through `/admin/registration`.
Record the actor and [mode change details](03-architecture.md#security-events) in the security log.

Apply saved changes immediately across all API instances without restarting. Coordinate the final
registration check and account creation with mode changes in PostgreSQL, even for previously issued
email codes. If account creation commits first, the account remains valid. If disabling registration
commits first, reject the signup without creating an account. Do not cache registration decisions
unless measurements justify revisiting this rule.

Open allows anyone to register, invitation-only requires a valid invitation and disabled blocks all
new registrations. Existing users can sign in under every mode. Keep remote registration closed by
default. When public signup is closed, prevent automatic account creation through
[email OTP](https://better-auth.com/docs/plugins/email-otp) with `disableSignUp: true`.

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
