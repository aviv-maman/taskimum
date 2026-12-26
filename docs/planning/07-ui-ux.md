# UI and UX

## Interaction and accessibility

Target WCAG 2.2 AA. Use a neutral base and restrained styling. Keep workspace identity above
expandable projects and the account menu below. Highlight active navigation. Keep breadcrumbs,
title, filters and contextual actions with the relevant page.

| Screen size | Behavior                                                     |
| ----------- | ------------------------------------------------------------ |
| Desktop     | Persistent sidebar, full task columns                        |
| Laptop      | Collapsible sidebar, adaptive columns                        |
| Tablet      | Collapsed or overlay navigation                              |
| Mobile      | Navigation drawer, simplified task rows, full-screen details |

| Section      | Layout                                    |
| ------------ | ----------------------------------------- |
| All projects | Grid by default, list alternative         |
| Overview     | Summary dashboard                         |
| Tasks        | Grouped list or Kanban board              |
| Task details | Dedicated page, contextual panel later    |
| Ideas        | Structured list                           |
| Milestones   | Progress-oriented list                    |
| Documents    | Document list and focused editor          |
| Repositories | Repository list and technical information |
| Settings     | Grouped forms and settings navigation     |

Overview summarizes project status, counts by task status,
[overdue](06-product-requirements.md#overdue-tasks) and urgent work, upcoming deadlines, milestone
progress and recent activity from existing data.

### Blocked tasks

When rejecting a [circular dependency](03-architecture.md#blocking-cycle-prevention), explain why
and show the task identifiers in order, for example `WEB-1 → WEB-2 → WEB-3 → WEB-1`.

Hide the blocked indicator on Done, Canceled and archived tasks. Otherwise show it when the task has
an [active blocker](06-product-requirements.md#active-blockers). When restoring a blocker would
reactivate dependencies, explain that effect in the restore UI.

### Kanban

Dropping a task in another column changes its status. Place it according to the active sort order.
Manual ordering remains deferred (DEF-006). If the update fails, restore the previous status and
position and show an error.

Provide a keyboard-accessible status control that requires no dragging.
[Announce the result](https://atlassian.design/components/pragmatic-drag-and-drop/accessibility-guidelines/)
to screen readers, including failures.

### Shared interface states

Use skeletons matching the layout while loading. For empty lists, explain how to get started and
offer the relevant creation action when allowed. For no matches, offer to clear search and filters.
Explain failures and offer retry where appropriate. Show inline validation errors, warn before
leaving unsaved work and confirm destructive actions. Give subtle success feedback where useful.
Manage keyboard focus consistently and respect reduced-motion preferences.

Provide separate archive views for supported resources. Mark archived records clearly, exclude them
from default lists and new assignments, and keep existing references visible. Explain read-only
restrictions and offer restoration when authorized. Follow the specific exceptions for each
resource.

## Routing

| Area                             | Plan                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| Routing hierarchy                | Workspace → Project → Resource                                                              |
| Workspace identifier             | Permanent [generated slug](03-architecture.md#workspace-slugs) without personal information |
| Project identifier               | Project key                                                                                 |
| Task identifier                  | Human-readable task ID                                                                      |
| Other resource identifiers       | UUID initially                                                                              |
| URL naming                       | Plural nouns, kebab-case                                                                    |
| Filters and sorting              | URL search parameters                                                                       |
| Task views                       | URL parameter with saved preference fallback                                                |
| Task details                     | Dedicated URL, contextual panel later                                                       |
| Parallel and Intercepting Routes | Evaluate when needed                                                                        |
| Route protection                 | Server-side authentication and backend authorization                                        |
| Loading and errors               | Native Next.js conventions                                                                  |
| Additional dependencies          | None                                                                                        |

Example path `/workspaces/ws-a73f19c82d46b051ef9037ac/projects/WEB/tasks/WEB-42`.

### Settings and administration

Use separate areas in the same Next.js application with shared components. Show Account settings in
the account menu and Administration only to the application owner.

| Route                                        | Purpose                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------- |
| `/settings`                                  | Personal account settings                                                  |
| `/settings/profile`                          | Name, generated avatar preview and preferences                             |
| `/settings/security`                         | Sign-in methods, sessions and recovery code regeneration for regular users |
| `/settings/agents`                           | [Connected agents](#connected-agents)                                      |
| `/admin`                                     | Redirect to `/admin/about` initially                                       |
| `/admin/about`                               | Build information                                                          |
| `/admin/registration`                        | [Registration controls](08-security.md#registration)                       |
| `/workspaces/{slug}/settings`                | [Workspace settings](#workspace-settings)                                  |
| `/workspaces/{slug}/projects/{key}/settings` | Project settings                                                           |

### Workspace settings

On All projects, show a **Workspace settings** link to `/workspaces/{slug}/settings` using the
[resolved personal workspace](03-architecture.md#workspace-ownership) slug. Omit the link when the
workspace is unavailable.

Adapt [Settings Form] with the time zone control from [Settings Panels]. Keep the existing
[application frame](#layout-and-typography) and [approved icons](#icons). Leave the sidebar for M2.

Use one [form](#forms) for the workspace name and time zone. Explain how the time zone affects
overdue calculations. Disable **Save changes** when there are no edits, a save is pending or any
conflict remains unresolved. **Cancel** restores both values from the last successful load or save
without a network request. Follow the [unsaved changes warning](#shared-interface-states) when
leaving.

Capture the submitted values, then disable both fields and **Cancel** until the save succeeds or
fails. If disabling a control would move focus to the document body, keep
[keyboard focus](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) visible in the form.
Respect any move the user makes elsewhere. On success, stay on the page, confirm the change and
refresh both fields from the [server response](03-architecture.md#workspace-settings).

On HTTP 409, preserve the entire draft and fetch the latest values through an authorized read. Show
the draft and saved value for each conflicting field. Offer two choices per field.

- **Use saved value** replaces the draft for that field with the latest saved value.
- **Keep my change** retains the draft and uses the latest saved value for comparison.

Neither choice submits the form. Once all conflicts are resolved, require another explicit **Save
changes** for any remaining edits. If nothing changed, keep saving disabled. Repeat the same review
if a field conflicts again.

### Connected agents

Show permissions as read-only details. Explain how to
[revoke and reconnect](11-ai-agents.md#runtime-mcp-integration) to change project access or
permissions.

In personal settings, show the user's MCP connections by name. For each connection, show authorized
projects, read or write permissions, creation date and last use. Provide a **Revoke access** button.
Ask for confirmation before [revoking access immediately](11-ai-agents.md#runtime-mcp-integration).

### Personal security activity

At `/settings/security`, show active sessions with sign-in IP, creation and expiration times and a
current-session indicator. Offer **Sign out** for the current session and **Revoke** for other
sessions. Confirm the selected device before
[revocation](08-security.md#individual-session-revocation). Separately show the user's own recent
[security events](08-security.md#security-events) with event type, IP and date when available. In
both lists, show [device labels](08-security.md#user-agent-privacy) such as `Chrome on Windows`.
Display `Unknown device` when identification fails. Exclude unattributed events. Translate the
[`unconfirmed` sign-out outcome](08-security.md#sign-out) as “Session revocation could not be
confirmed.”

### Authentication entry

Use the centered [Login Card] for email and OTP entry. Add [Form Wizard] progress for recovery and
onboarding. Show only the current step's inputs. Keep completed credentials out of summaries.

Default `/sign-in` to existing-account **Sign in**. Offer **Send sign-in code** and **Recover your
account**. Only explicit selection of **Create an account** enters registration on the same page.
Explain personal workspace creation. Offer **Send verification code** and a return to sign-in. Use
**Sign in** or **Create account** for the final explicit submission. Never offer automatic
registration after a failed sign-in.

Show registration only on confirmed [availability](03-architecture.md#sign-in-contracts). On a
confirmed disabled response hide it and explain why. On failed, unavailable or malformed responses
hide it temporarily without claiming it was disabled. Keep sign-in available when healthy. Never
carry an open form's availability decision into server authorization.

Require [sign-out before switching accounts](08-security.md#session-navigation-and-privacy). Clear
stale forms on authentication changes and reconcile the browser's actual session, including after
interrupted sign-in or registration. Never replay a write or automatically request another code. For
committed registration without a session, offer fresh existing-account sign-in.

Route incomplete users to `/onboarding` first. Prefill any saved [display name](#display-name) and
allow reconfirmation. Resume [recovery code setup](#recovery-code-setup) for regular users. Keep
sign-out, necessary reauthentication, repair and accessibility controls available. After completion,
continue to the [authorized destination](08-security.md#session-navigation-and-privacy). For
authenticated visits to sign-in or a confirmed switch, resume onboarding or open All projects. After
confirmed sign-out return to sign-in. Never reuse another account's destination.

### OTP resend

Use a single labelled text input with `inputmode="numeric"`, `autocomplete="one-time-code"` and
`maxlength="6"`. Preserve leading zeros and allow
[whole-code paste and autofill](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html).
Support keyboard submission, visible focus and associated errors. Never auto-submit or auto-resend.
Disable duplicate pending actions. Changing email or intent clears local verification state only.
Clear the previous input on accepted resend. Keep codes and addresses out of URLs, diagnostics,
persistent browser storage and cross-tab messages.

Show the remaining [resend cooldown](08-security.md#otp-rate-limits) in seconds. Disable resend
during the countdown and respect the server’s `Retry-After` response. Announce resend availability
without announcing every second.

At M1.3, translate [sign-in responses](03-architecture.md#sign-in-contracts) with next-intl. Use
plural forms for the remaining seconds.

| Situation              | English message                                                         |
| ---------------------- | ----------------------------------------------------------------------- |
| Accepted or suppressed | If this address is eligible, you’ll receive a sign-in code shortly.     |
| Invalid email          | Enter a valid email address.                                            |
| Invalid code format    | Enter the six-digit code.                                               |
| Verification rejected  | This code is invalid or has expired.                                    |
| Rate limited           | Too many attempts. Please try again in {seconds} seconds.               |
| Service unavailable    | We’re unable to process your request right now. Please try again later. |

Translate these additional messages. Show existing-account guidance consistently on registration.

- **Registration request** — If this address is eligible, you’ll receive a verification code
  shortly.
- **Existing account** — If you already have an account, sign in instead.
- **Registration disabled** — New account registration is currently disabled.
- **Replacement OTP** — Only the latest code can be used.
- **Resend available** — You can now request another code.
- **Interrupted registration** — We couldn't confirm whether your account was created. Try signing
  in before registering again.
- **Interrupted sign-in** — We couldn't confirm whether you signed in. Please check your session
  before trying again.
- **Authentication changed** — Your sign-in status has changed. Please continue with your current
  account or start again.

### Reauthentication prompt

Open the prompt only for
[`403 REAUTHENTICATION_REQUIRED`](03-architecture.md#reauthentication-contracts). Never send a code
automatically. At opening, capture `sessionId` from the authenticated
[current-session response](08-security.md#browser-authentication-responses) as `expectedSessionId`.
Keep it fixed in memory until the prompt closes. Exclude it from logs, URLs and broadcast messages.
Keep pending action context in memory only.

Translate with next-intl and reuse the [OTP messages and resend controls](#otp-resend).

| Situation                | English message                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------- |
| Dialog title             | Confirm your identity                                                                         |
| Explanation              | For your security, enter a sign-in code before continuing.                                    |
| Request button           | Send code                                                                                     |
| Verification button      | Verify                                                                                        |
| Cancellation             | Cancel                                                                                        |
| Session changed          | Your session has changed. Please start again.                                                 |
| Verification successful  | Your identity has been confirmed. Review and confirm your action.                             |
| Interrupted verification | We couldn't confirm that verification was completed. Please check your session and try again. |

- On close, clear the entered OTP and captured UUID. Restore keyboard focus to the relevant control.
  Closing before issuance sends nothing. After issuance or an incorrect attempt, preserve the shared
  code, expiry, cooldown and remaining budgets. Never store the code in browser storage.
- On cancellation during verification, stop unnecessary client work and
  [reconcile uncertain results](08-security.md#interrupted-reauthentication). Cancellation after
  replacement preserves the new session. Never resume a cancelled action.
- On confirmed replacement, [notify other tabs](03-architecture.md#cross-tab-authentication) and
  clear stale prompts and renewal schedules. Discard pending actions on account changes. On
  `SESSION_CHANGED`, close the stale prompt and require a deliberate restart.
- After successful reauthentication, return to confirmation. Clear typed destructive confirmations
  and require the user to enter them again, including for permanent project deletion. Restart an
  [email change](08-security.md#email-changes) if its initiating session was replaced.

### Display name

Create every account, including the application owner, with the temporary display name `User`. Never
derive it from the email address. Ask for a display name after the first successful sign-in. Allow
later edits at `/settings/profile`.

Trim surrounding whitespace and require 1–100 characters. Support Unicode, including Hebrew. Allow
duplicates and the literal name `User`.

### Avatars

For the MVP, derive initials from the display name with Unicode support, including Hebrew. Derive a
consistent background color from the user ID so renaming does not change it. Use no uploads or
external avatar services.

### Recovery code setup

After the [display name](#display-name) step, explain
[recovery codes](08-security.md#regular-user-recovery) and require **Generate recovery codes** for
regular users without a set. Show each set once. Require **I've saved my recovery codes** to finish
onboarding. If a complete set already exists when setup resumes, offer **I've already saved my
recovery codes** or **Generate new recovery codes**. Skip this step and hide regeneration for the
application owner.

Use the same regeneration confirmation in setup and at `/settings/security`. Capture the
[set version](03-architecture.md#recovery-code-contracts) when opening confirmation. Preserve it
through reauthentication and require explicit confirmation again. Never silently replace it with a
newer version. Bind saved-code confirmation to the displayed set or the existing set identified when
resuming setup. On `RECOVERY_CODES_CHANGED`, discard the stale prompt and codes and require a new
decision. If the account changes during issuance, regeneration, repair or confirmation, discard the
context, codes and late results. Never carry an action over to another account.

Translate the following messages. Use **Cancel** and **Generate new codes** for regeneration.

- **Setup** — Save these recovery codes somewhere secure. If you lose access to your email and all
  your recovery codes, you may permanently lose access to your account. Administrators cannot
  restore your access.
- **Regeneration** — Generating new recovery codes will permanently invalidate all 10 existing
  codes. Save the new codes somewhere secure.
- **Stale confirmation** — Your recovery codes have changed since you opened this page. Refresh the
  page before generating another set.
- **Clipboard and file privacy** — Keep copied codes and downloaded files private. Anyone with
  access to them may be able to recover your account.
- **Clipboard failure** — We couldn't copy your recovery codes. Select and copy them manually.
- **Confirmed generation with interrupted display** — Your recovery codes were generated, but we
  couldn't display them. Generate a new set if you didn't save them.
- **Uncertain initial issuance** — We couldn't confirm whether your recovery codes were generated.
  Check your recovery code settings before continuing.
- **Uncertain regeneration** — We couldn't confirm whether your recovery codes were replaced. Check
  your recovery code settings and generate a new set before relying on them.
- **Inconsistent set** — Your recovery codes are unavailable. Generate a new set to restore account
  recovery.
- **Repair confirmation** — This will permanently invalidate any remaining recovery codes and
  generate 10 new ones. Save the new codes somewhere secure.

Show set integrity information only to the authenticated account holder. Offer
[repair](08-security.md#recovery-code-repair) only for a confirmed inconsistent set. Capture the
initiating session when opening the confirmation. Use the regeneration display and interruption
messages for repair according to the confirmed outcome.

For every set, provide explicit **Copy** and **Download** actions. Keep manual selection available
when [clipboard access](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText) fails.
Download plain text as `taskimum-recovery-codes.txt` with one code per line and no email or account
identifiers. Never overwrite the clipboard automatically or persist codes in browser storage. Clear
the display on exit, sign-out or account change. Prevent redisplay through reload, browser history
and back/forward cache restoration.

### Recovery completion

For [regular recovery](08-security.md#regular-user-recovery), collect the original email, saved code
and proposed replacement address. Clear the initial code from application-controlled form state
after processing. Never persist it across steps. Require the user to type or paste the same code
again alongside the replacement email OTP at final confirmation.

Show the exact normalized replacement address before confirmation. Translate these messages.

- **Recovery request** — If the recovery details are valid, a verification code will be sent to the
  new email address.
- **Recovery unavailable** — We couldn't verify your recovery details. Check the information you
  entered and try again.
- **Email change** — Your email address will change to {email}. You will be signed out on all
  devices, and all 10 existing recovery codes will become invalid.
- **Owner email change** — Your email address will change to {email}. You will be signed out on all
  devices.
- **Account recovery** — Your account will be recovered using {email}. All existing sessions and
  recovery codes will become invalid. You will receive 10 new recovery codes.
- **Uncertain change** — We couldn't confirm whether your email address was changed. Check both
  email accounts for notifications before continuing. Do not create a new account.

While the result is uncertain, offer **Sign in to an existing account** and **Return to recovery**.
Hide registration throughout this journey. Require `sign-in` for requests, resends and submission.
Never automatically select another address or send a code. Neither missing mail nor successful
authentication proves the outcome of the earlier recovery.

After a confirmed change, show regular users the
[replacement codes](08-security.md#regular-user-recovery) once with the
[setup controls](#recovery-code-setup). Require confirmation that the user saved the codes before
redirecting to sign-in with the new email address. A missed or interrupted display leaves the change
committed. Sign in with the new address and regenerate codes at `/settings/security` if needed.

### Administration About page

Show the application version and separate frontend and backend commit IDs, each with a copy button.
Use each deployed component’s own [build information](03-architecture.md#build-identification) so
mismatched deployments are visible. Restrict the page to the
[application owner](08-security.md#application-administration).

## Styles

Use CSS logical properties such as `margin-inline-start` to prepare for right-to-left layouts.
Follow the [internationalization settings](04-configuration.md#internationalization) and introduce a
language selector with the second supported language.

| Area               | Plan                                             |
| ------------------ | ------------------------------------------------ |
| Styling            | Plain CSS                                        |
| Organization       | Global styles + colocated component CSS          |
| Cascade management | Native CSS layers                                |
| Class naming       | Component-prefixed kebab-case                    |
| Component states   | Native selectors and data attributes             |
| Design tokens      | Astryx first, application-specific extensions    |
| Themes             | System by default, with Light and Dark overrides |
| Theme management   | [Astryx Neutral](#theme-registration)            |
| Responsive layouts | Media and container queries                      |
| Component library  | Astryx UI                                        |
| CSS preprocessing  | None initially                                   |
| CSS-in-JS          | None                                             |

| File            | Responsibility                                   |
| --------------- | ------------------------------------------------ |
| `globals.css`   | Global CSS entry point                           |
| `layers.css`    | CSS cascade layer ordering                       |
| `tokens.css`    | Application-specific design tokens               |
| `themes.css`    | Light and dark theme overrides                   |
| `base.css`      | Global element styles and defaults               |
| `utilities.css` | Small collection of genuinely reusable utilities |
| Component CSS   | Component-specific styling                       |

### Theme registration

From `apps/web`, run `pnpm exec astryx theme add neutral` to register the installed
[Neutral theme](https://astryx.atmeta.com/docs/theme). Use the generated
`apps/web/src/astryx-themes.ts` for the built theme, stylesheet and fonts. Remove duplicate Neutral
imports. Keep `@astryxdesign/core/reset.css`, `@astryxdesign/core/astryx.css`, cascade layer order
and application styles in `globals.css`. Verify
[production CSS order](https://nextjs.org/docs/app/getting-started/css#ordering-and-merging), fonts
and branding in both light and dark modes, including the standalone global error screen.

Commit the module exactly as generated and regenerate it through the Astryx CLI. Apply the
[Biome exclusions](05-coding-conventions.md#biome-file-scope) and add
`apps/web/src/astryx-themes.ts` to `ignorePaths` in `cspell.config.jsonc` under the
[generated-file policy](10-development-workflow.md#spell-checking). Keep TypeScript checks enabled.
Verify that saving and running checks leave the file unchanged and Astryx recognizes both CSS
imports.

Keep the indigo accent, default typography and comfortable density. Prefer Astryx tokens that match
the design and preserve Taskimum-specific branding. If built-in tokens cannot express the design,
extend Neutral with `defineTheme` and build the extension with `pnpm exec astryx theme build <file>`
after each edit. Register the built theme with `pnpm exec astryx theme add <slug>` and select it
with `pnpm exec astryx theme use <slug>`. The initial setup needs no extra dependency or custom
theme build.

### Appearance preferences

Remember Light and Dark in the [appearance cookie](04-configuration.md#appearance-cookie) for this
browser across sign-out and account switches. Other open tabs pick up the saved choice on their next
full reload. Other browsers and devices keep independent preferences.

For the first paint, set `data-theme="light"` or `data-theme="dark"` on the server-rendered `<html>`
and initialize [Astryx](https://astryx.atmeta.com/docs/theme) with the same mode. System follows the
operating system and omits `data-theme`. Use System for missing or invalid cookies and on the
standalone [global error screen](04-configuration.md#experimental-features-and-error-pages). Apply
the normal preference to sign-in, registration, onboarding, authenticated pages and 404s.

Apply selections immediately in [Providers](04-configuration.md#shared-providers-and-navigation).
Preserve drafts, navigation, scroll position, keyboard focus, authentication and onboarding state.
Keep the latest selection in React even if saving fails or the browser silently blocks cookies. On
Server Action failure, show a non-blocking translated warning, “Your appearance has changed, but we
couldn't save your preference.” Never retry automatically or send a separate request to confirm
storage.

### Astryx template references

Use these examples as starting points for the [Astryx workflow](11-ai-agents.md#astryx-workflow).
Choose designs at the relevant milestone. The examples do not expand product scope. Use a wizard
only when splitting a task into steps helps the user.

| Milestone | Area                         | Astryx previews                                                                           | What to compare                                                                     |
| --------- | ---------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| M1        | Sign-in and recovery         | [Login Card], [Form Wizard]                                                               | Email entry and progress through recovery steps                                     |
| M1–M2     | Account and project settings | [Settings Panels], [Settings Form], [Settings Dialog]                                     | Section navigation, grouped forms and appearance previews within the planned routes |
| M2        | Projects and navigation      | [Side Nav], [Card Grid]                                                                   | Collapsible navigation, project search and empty states                             |
| M3        | Task list                    | [Grouped Table], [Filterable Table]                                                       | Status groups, counts and filters that reflect the URL                              |
| M3–M4     | Task details and subtasks    | [Work Item Detail], [Tree Table]                                                          | Property layout, activity and task hierarchy on a dedicated page                    |
| M5        | Agent permissions            | [Inline Wizard], [Vertical Wizard]                                                        | Step summaries and review of project access before confirmation                     |
| M6        | Documents                    | [File Explorer]                                                                           | Document selection and metadata alongside the list                                  |
| M7        | Project overview             | [Project Status Dashboard], [Executive Summary Dashboard], [Service Monitoring Dashboard] | Status counts, milestone progress and alerts for overdue work                       |
| M7        | Board                        | [Kanban Board]                                                                            | Status columns and cards with a keyboard alternative to dragging                    |
| M8        | Invitations                  | [Dialog Wizard]                                                                           | Short flows that keep the surrounding page visible                                  |

[Login Card]: https://astryx.atmeta.com/playground?template=login-card
[Form Wizard]: https://astryx.atmeta.com/playground?template=form-wizard
[Settings Panels]: https://astryx.atmeta.com/playground?template=settings-sidebar
[Settings Form]: https://astryx.atmeta.com/playground?template=settings
[Settings Dialog]: https://astryx.atmeta.com/playground?template=settings-dialog
[Side Nav]: https://astryx.atmeta.com/playground?template=shell-side-nav
[Card Grid]: https://astryx.atmeta.com/playground?template=library
[Grouped Table]: https://astryx.atmeta.com/playground?template=table-grouped
[Filterable Table]: https://astryx.atmeta.com/playground?template=table-filter
[Work Item Detail]: https://astryx.atmeta.com/playground?template=work-item-detail
[Tree Table]: https://astryx.atmeta.com/playground?template=table-tree
[Inline Wizard]: https://astryx.atmeta.com/playground?template=form-wizard-inline
[Vertical Wizard]: https://astryx.atmeta.com/playground?template=form-wizard-vertical
[File Explorer]: https://astryx.atmeta.com/playground?template=file-explorer
[Project Status Dashboard]: https://astryx.atmeta.com/playground?template=dashboard-progress
[Executive Summary Dashboard]: https://astryx.atmeta.com/playground?template=dashboard-scorecard
[Service Monitoring Dashboard]: https://astryx.atmeta.com/playground?template=dashboard-alert-rail
[Kanban Board]: https://astryx.atmeta.com/playground?template=kanban-board
[Dialog Wizard]: https://astryx.atmeta.com/playground?template=form-wizard-dialog

### Layout and typography

Use [Astryx layout components](https://astryx.atmeta.com/docs/layout) inside `AppFrame`. Let
`AppShell` provide the main landmark and skip link. Keep the Taskimum brand and appearance selector
in the header. Add the [sidebar and mobile navigation](#navigation-and-discovery) at M2.

Prefer `HStack` and `VStack` for rows and columns, `Grid` for responsive grids and `Section` for
content groups. Use `Heading` with the correct level and `Text` with `as="p"` for paragraphs. Keep
custom CSS for the project illustration. Preserve the current design and responsive behavior. Verify
heading order, a single main landmark and keyboard focus after using the skip link. Keep the
appearance selector labelled, preserve error alerts and hide decorative art from assistive
technologies. Retain native elements where needed for semantics.

### Icons

Prefer built-in Astryx icons. For missing icons, pass the Lucide React SVG component directly to the
[Astryx Icon component](https://astryx.atmeta.com/docs/icons) so Astryx controls size and color. Use
SVG icons sized with design tokens. Inherit the surrounding text color by default. Keep the visual
style consistent across libraries and create custom icons only when necessary. Hide decorative icons
from assistive technologies and give every icon-only button an accessible name.

### Session expiry and sign-out

When a session expires, redirect to sign-in and return to the
[validated internal destination](08-security.md#session-navigation-and-privacy) after
authentication. Never replay an interrupted write automatically. For an otherwise valid session
outside the [freshness window](08-security.md#recent-authentication), follow the
[reauthentication prompt](#reauthentication-prompt) for protected actions.

Allow immediate [current-session sign-out](08-security.md#sign-out) without unsaved changes. For
unsaved work, ask “Sign out?” with “You have unsaved changes that will be lost when you sign out.”
Offer **Cancel** and **Sign out**. Always confirm **Sign out everywhere**. When other tabs may have
unsaved work, warn that signing out affects all open Taskimum tabs. Never wait for acknowledgement
from another tab, silently save drafts or submit pending edits.

On sign-out, cancel pending private requests and clear private views, cached account and workspace
data and sensitive forms across [open tabs](03-architecture.md#cross-tab-authentication). Preserve
non-sensitive preferences such as appearance. Clear private state on confirmed remote revocation.
Never let a delayed sign-out response apply the previous account's state to a new account.

<!-- cspell:words pagehide pageshow -->

Conceal sensitive views before suspension using [`pagehide`](https://web.dev/articles/bfcache). On
restoration from the back/forward cache, use `pageshow` to revalidate the browser's actual
credential before revealing any private content. Keep it hidden throughout reconciliation, even
during an outage. Never renew or poll as part of restoration.

Report local success only after receiving the cleanup response and clearing private client state.
After an interrupted request, reconcile before offering a deliberate retry if still authorized.
Translate these warnings with next-intl.

- **Server revocation unconfirmed after local cleanup** — You have been signed out on this device.
  We could not confirm that your server session was ended.
- **Server session confirmed active after local cleanup** — You have been signed out on this device,
  but your server session is still active.
- **Request incomplete** — We couldn't confirm that you were signed out. Please try again.
- **Account-wide revocation unconfirmed after local cleanup** — You have been signed out on this
  device. We couldn't confirm that all your server sessions were ended.
- **Individual revocation unconfirmed** — We couldn't confirm that this session was ended. Refresh
  the session list and try again if it is still active.

### Archived project view

Show [archived projects](06-product-requirements.md#archived-projects) and their contents as
read-only. Keep document export available. Explain that editing requires restoration and offer
project restore and permanent deletion only to authorized users.

### Project icons and colors

Offer predefined choices only. Map [stored names](03-architecture.md#project-icons-and-colors) to
[Astryx or Lucide icons](#icons) and theme-specific colors so light and dark themes can use
different shades without changing project data.

## Forms

Prefer uncontrolled inputs unless live interaction requires controlled state. Validate again on the
server.

| Area                                                  | Plan                                                                                                           |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Form management                                       | Native HTML and React                                                                                          |
| Form components                                       | Astryx UI                                                                                                      |
| Validation                                            | Zod and native HTML                                                                                            |
| Validation timing                                     | Blur, subsequent changes and submission                                                                        |
| Mutations                                             | Server Actions                                                                                                 |
| Pending states                                        | Use native React hooks to show saving progress and block duplicate submissions while the same save is pending. |
| Error messages                                        | Field-level and form-level                                                                                     |
| Error translation                                     | next-intl                                                                                                      |
| Saving strategy                                       | Hybrid explicit and immediate                                                                                  |
| [Edit conflicts](03-architecture.md#concurrent-edits) | Preserve unsaved content in the editor. Explain the conflict and let the user decide how to resolve it.        |
| Rich-text autosave                                    | Deferred                                                                                                       |
| Notifications                                         | Astryx first                                                                                                   |
| Undo                                                  | Real backend operations                                                                                        |
| Destructive actions                                   | Appropriate confirmation                                                                                       |
| Unsaved changes                                       | Dirty-state tracking                                                                                           |
| Additional form libraries                             | None initially                                                                                                 |

### Repository reference removal

Before confirmation, name the reference, show the total number of affected tasks and how many are
archived, and explain that the tasks and external repository will remain.

### Label deletion

Before confirmation, show the label name, the total number of affected tasks and how many of those
are archived. Make clear that the tasks will remain.

> **Delete label “Frontend”?**
>
> This label will be removed from 24 tasks, including 6 archived tasks. The tasks themselves will
> not be deleted.

### Archived milestones

When switching to Archived, select Completed and Canceled, reset the overdue filter to All and
disable Overdue only. **Clear filters** restores the
[milestone filter defaults](06-product-requirements.md#milestone-filters). Require
[restoration](06-product-requirements.md#milestone-archive-and-deletion) before editing the
milestone itself or reopening it.

### Individual milestone deletion confirmation

Ask “Permanently delete this milestone?” Show the project name, milestone title, total assigned
tasks and how many are archived. Explain that the milestone and its description will be permanently
deleted, all assigned tasks will remain without this milestone and deletion cannot be undone.

Offer **Cancel** and **Permanently delete**. Focus **Cancel** initially. Do not require typing. If
[deletion checks](03-architecture.md#milestone-deletion-checks) detect stale information, refresh
the details for authorized users and require confirmation again.

### Milestone selector

Offer only [eligible milestones](06-product-requirements.md#milestone-assignments) for new
assignments. Always show the current assignment, even when the milestone is Completed, Canceled or
archived. Allow clearing or replacing it on a non-archived task.

### Milestone completion warning

Before [completing a milestone](06-product-requirements.md#milestone-status-transitions) with
[eligible unfinished tasks](06-product-requirements.md#milestone-progress), warn that those tasks
will remain unfinished. Allow the user to proceed or cancel.

### Milestone scheduling warning

Show a non-blocking warning when assigning a task or editing either date creates a
[scheduling conflict](06-product-requirements.md#milestone-target-dates). Show both dates so the
user can decide whether to change them.

### Archived ideas

Show [archived ideas](06-product-requirements.md#idea-archive-and-deletion) as read-only. Offer
Restore and Permanently delete according to project permissions.

### Individual idea deletion confirmation

Ask “Permanently delete this idea?” Show the idea title and project name. Explain that the idea, its
description and standalone links will be permanently deleted and that this cannot be undone. Show
the standalone link count, the total number of associated tasks and how many are archived. State
that all those tasks will remain.

Offer **Cancel** and **Permanently delete**. Focus **Cancel** initially. Do not require typing the
idea title.

If the [deletion checks](03-architecture.md#individual-idea-deletion) find a restored idea, block
deletion. If the idea remains archived but changed or the displayed counts differ, refresh the
details and require fresh confirmation. Never retry automatically. Inform authorized users if the
idea was already deleted. If access was lost, show no updated details.

### Task timeline ordering

In All, Comments and Changes, open the latest batch of entries and display them oldest first. Use a
**Load earlier** button to insert the [previous batch](03-architecture.md#task-timeline-pagination)
above existing entries. Omit automatic infinite scrolling for the MVP. Keep edited comments in their
original position. Omit the sorting toggle for the MVP.

For [title and description edits](03-architecture.md#task-activity-records), show who updated which
fields without displaying their contents. Keep other changes from the same save in the same entry.

For [label changes](03-architecture.md#task-activity-records), show the current label name even for
earlier entries. If the label was deleted, use “a deleted label” for both additions and removals.

For repository assignment changes, show the current display name. If the project reference was
removed, use “a deleted repository” for both additions and removals.

For [parent changes](03-architecture.md#task-activity-records), show each referenced parent by its
current task identifier. Use “a deleted task” when the parent no longer exists.

For milestone assignment changes, display the current title of each referenced milestone, including
archived milestones. Use “a deleted milestone” for a deleted reference.

Show the [responsible user](03-architecture.md#activity-authorship) for each activity entry. For AI
actions, also show the original connection name and mark revoked connections.

### Revoked connection comments

Keep the [original attribution](03-architecture.md#comment-authorship) visible and mark the
connection as revoked, for example “Codex · via Alice · Revoked connection”.

### Affected comment counts

Show the number of comments that [permanent deletion](03-architecture.md#comment-deletion) will
remove in the task or project confirmation. Count all tasks being deleted, including archived tasks
in a project. Exclude comments on subtasks that will survive.

### Individual task deletion confirmation

Ask “Permanently delete this task?” Show the project name, task identifier and title. Explain that
deleting the task, description, activity history, comments and standalone links cannot be undone.
Show the [affected comment count](#affected-comment-counts), standalone link count and number of
subtasks that will become independent tasks, including archived subtasks. Explain that removing
relationships and assignments preserves other tasks, ideas, labels, repositories and milestones.

Offer **Cancel** and **Permanently delete**. Focus **Cancel** initially. Do not require typing. If
the [deletion checks](03-architecture.md#task-version) detect changed information, refresh the
details for authorized users and require fresh confirmation.

### Comment deletion conflicts

If the [comment changed](03-architecture.md#comment-deletion), explain that it was updated while
confirmation was open. Show the latest text and require fresh confirmation before retrying. If the
comment was already deleted, inform the user and refresh the timeline. If access was lost, stop
without showing updated content.

### Comment edit conflicts

On a [stale comment edit](03-architecture.md#task-comment-storage), keep the unsaved text in the
editor. Reuse the [description conflict controls](#task-description-conflicts) to compare, copy,
manually merge or confirm discarding the draft. Recheck the reviewed version on every retry.

### Task description conflicts

For tasks, ideas and milestones, when a
[description save conflicts](03-architecture.md#concurrent-edits), keep the draft in the editor.
Explain that the saved description changed and the draft is still available.

- **Review changes** shows the latest saved description and the draft for comparison and manual
  merging.
- **Copy my changes** copies the unsaved content without changing either version.
- **Discard my changes** loads the latest saved version only after confirmation.

When saving a manual merge, check the version the user reviewed. If someone saved another change in
the meantime, preserve the edited draft and repeat the review.

### Document rename conflicts

If a [rename conflicts](03-architecture.md#document-renames) with another edit, keep the proposed
title and display the latest saved title alongside it. Let the user review, revise and retry using
the reviewed title as the new original. Distinguish this from a duplicate title on another document.

### Document edit conflicts

On a [document content conflict](03-architecture.md#document-content-version), keep the draft in the
editor. Reuse the [description conflict controls](#task-description-conflicts) to compare the draft
with the latest saved document, copy or manually merge changes, or confirm discarding the draft.
Preserve the merged draft if another conflict occurs on retry.

### Document saving

Offer **Save**, `Ctrl+S` and `Cmd+S`. Warn before leaving with unsaved changes. Keep the draft
available after failed saves. Defer autosave.

### Document size warnings

Warn when the draft reaches 80% of either [document limit](03-architecture.md#document-size-limits).
Identify whether visible text or serialized content size is near or over its limit. If a save is
rejected for size, keep the local draft available for editing and retry.

### Markdown import titles

Suggest the filename without its final extension and let the user edit it before importing. If the
title is invalid or [already taken](06-product-requirements.md#markdown-import-titles), explain the
problem beside the title field and keep the file selected while the user corrects it, including
after a conflict at save time. Keep the selection in the browser without
[retaining uploaded files](03-architecture.md#file-and-object-storage) on the server.

## Navigation and discovery

Use [English initially](04-configuration.md#internationalization). Draw on Linear, Notion and
GitHub. Design desktop-first with functional smaller layouts.

Default to All projects at `/` on entry and Overview when opening a project. Support project search
by name and key. For task views, use an explicit URL choice first, then the
[saved preference](03-architecture.md#view-preferences), then List.

Use a collapsible sidebar. Personal workspace contains Projects and Account settings. Within a
project show Overview, Tasks, Ideas, Milestones, Documents, Repositories and Settings only as
implemented. Avoid placeholders.

Offer List and Kanban. Open tasks on dedicated shareable pages. Use
[project task search](06-product-requirements.md#task-search). Filter by status, type, priority,
labels and due date. Combine values within a category with OR and categories with AND. Persist
filters in URL parameters where appropriate. Separate archive view. See
[task behavior](06-product-requirements.md#task-behavior).
