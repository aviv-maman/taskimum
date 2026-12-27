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

### Copy buttons

Use `CopyButton` from `apps/web/src/components/copy-button.tsx` with a required `value` and
localized `label`, `successMessage` and `failureMessage`. Omit the button for unavailable values.
Use an Astryx button and copy icon. Default to `variant="label"` with visible text for recovery
codes. Use `variant="icon"` on About with a tooltip and accessible name identifying the field.

Call
[`navigator.clipboard.writeText()`](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText)
only on explicit activation. If unavailable or denied, show manual copy instructions. Never retry
with `document.execCommand`. Keep the copied value out of tooltips, status messages, diagnostics and
browser storage.

Keep focus and the accessible name stable. Block repeated activation during a pending write. Report
each result once in a
[status region](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/status_role)
below the control. Show a checkmark and success text for 2,000 ms. Keep failure instructions visible
until retry or value change. Clear previous feedback on either, ignore stale results and cancel
timers on unmount.

### Shared interface states

Use skeletons matching the layout while loading. For empty lists, explain how to get started and
offer the relevant creation action when allowed. For no matches, offer to clear search and filters.
Explain failures and offer retry where appropriate. Show inline validation errors, warn before
leaving unsaved work and confirm destructive actions. Give subtle success feedback where useful.
Manage keyboard focus consistently and respect reduced-motion preferences.

Share one navigation guard across workspace settings, profile, onboarding and
[registration settings](#administration-registration-page). Use each form's unsaved state, including
unresolved conflicts and display name edits. Warn on same-tab navigation, including the brand link,
Back, Forward, multi-entry jumps and document unload. Use
[Next.js onNavigate](https://nextjs.org/docs/app/api-reference/components/link#onnavigate) for
client-side links. Preserve keyboard activation and modified clicks. Clear protection after a
successful save, cancellation, unmount or account change. Never block required authentication
redirects or session invalidation.

Provide separate archive views for supported resources. Mark archived records clearly, exclude them
from default lists and new assignments, and keep existing references visible. Explain read-only
restrictions and offer restoration when authorized. Follow the specific exceptions for each
resource.

#### Notifications and errors

Use a mounted `Text` with `role="status"` for saves and resend availability. Use built-in field
validation and [workspace conflict banners](#workspace-settings). Use a warning `Banner` for
appearance save failures and keep uncertain outcomes visible in a warning `Banner`. Announce each
message once. Defer temporary toasts.

Use an error [Banner](https://astryx.atmeta.com/components/Banner) with **Try again** when
authentication is unavailable. For
[application and global errors](04-configuration.md#experimental-features-and-error-pages), use
`Banner` with `status="error"`, `role="alert"`, `collapsible={false}` and `isDismissable={false}`.
Announce the translated level-one heading and description together. Keep **Try again** outside the
alert and use the boundary's retry handler. Use `VStack as="main"` on the standalone global error
screen.

Keep the HTTP 404 response. Use `EmptyState` with `headingLevel={1}`, translated text and a **Back
to projects** link in its actions. Omit the decorative icon and error alert.

#### Confirmations

Use [AlertDialog](https://astryx.atmeta.com/components/AlertDialog) for sign-out with unsaved
changes, sign-out everywhere, revoking another session, and replacing or repairing recovery codes.
Focus **Cancel** initially. Keep [reauthentication](#reauthentication-prompt) in `Dialog`, retain
explicit identity confirmation steps and use the [navigation guard](#shared-interface-states) when
leaving drafts.

On confirmation, capture the operation and target, close the dialog immediately and show progress on
the originating control. Block duplicate submissions until completion. Keep focus visible. Reconcile
uncertain results before offering another destructive attempt. Never replay automatically.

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
| `/admin`                                     | Redirect to `/admin/about`                                                 |
| `/admin/about`                               | [Build information](#administration-about-page)                            |
| `/admin/registration`                        | [Registration controls](#administration-registration-page)                 |
| `/workspaces/{slug}/settings`                | [Workspace settings](#workspace-settings)                                  |
| `/workspaces/{slug}/projects/{key}/settings` | Project settings                                                           |

Keep the existing application frame. Adapt [Settings Panels] for navigation between **About** and
**Registration** and [Settings Form] for the registration controls. Leave the full application
sidebar for M2. Apply [owner authorization](08-security.md#application-administration) throughout.

### Workspace settings

On All projects, show a **Workspace settings** link to `/workspaces/{slug}/settings` using the
[resolved personal workspace](03-architecture.md#workspace-ownership) slug. Omit the link when the
workspace is unavailable.

Adapt [Settings Form] with the time zone control from [Settings Panels]. Keep the existing
[application frame](#layout-and-typography) and [approved icons](#icons). Leave the sidebar for M2.

Keep one [form](#forms) in a `Card`. Use `FormLayout`, a workspace name `TextInput` and a searchable
[Selector](https://astryx.atmeta.com/components/Selector) with built-in field validation. Explain
how the time zone affects overdue calculations. Combine `Intl.supportedValuesOf("timeZone")`, `UTC`,
`Etc/GMT-1` through `Etc/GMT-14`, `Etc/GMT+1` through `Etc/GMT+12` and the saved, draft and
conflicting identifiers whenever they change. Deduplicate without rewriting identifiers. Keep
[server validation](03-architecture.md#workspace-time-zone) authoritative.

Keep **Save changes** and **Cancel** in a wrapping `HStack`. Disable saving for unchanged or invalid
drafts, pending saves and unresolved conflicts. **Cancel** restores the last loaded or saved values,
including newer values explicitly reviewed during conflict resolution, without a network request.
Use the [shared navigation guard](#shared-interface-states) when leaving.

Capture the submitted values, then disable both fields and **Cancel** until the save succeeds or
fails. If disabling a control would move focus to the document body, keep
[keyboard focus](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/) visible in the form.
Respect any move the user makes elsewhere. On success, stay on the page, confirm the change and
refresh both fields from the [server response](03-architecture.md#workspace-settings).

On HTTP 409, preserve the entire draft and fetch the latest values through an authorized read.
Announce the conflict once. Under each affected field, show its saved value in a
[Banner](https://astryx.atmeta.com/components/Banner) with `status="warning"`,
`isDismissable={false}`, `collapsible={false}` and `role="group"`. Give each group a translated
field-specific name. Keep the draft and both choices visible.

- **Use saved value** replaces the draft for that field with the latest saved value.
- **Keep my change** retains the draft and uses the latest saved value for comparison.

Neither choice submits the form. After either choice, return focus to the name input or time zone
trigger without opening the selector. Update only that field's comparison value. Once all conflicts
are resolved, require another explicit **Save changes** for any remaining edits. If nothing changed,
keep saving disabled. Repeat the same review if a field conflicts again.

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
[revocation](08-security.md#individual-session-revocation). Use a
[MetadataList](https://astryx.atmeta.com/components/MetadataList) per session with `columns={1}` and
`label={{ position: "top" }}`.

Below session management, add **Recent security activity** using the section layout from
[Settings Form]. Explain the [list limit](03-architecture.md#security-events) with the following
text, using [`retentionDays`](03-architecture.md#personal-security-activity) and the singular “day”
for one day.

> Showing up to 10 of your most recent security events from the past 30 days.

Use a compact [ListItem](https://astryx.atmeta.com/components/ListItem) for each event. Show the
translated action and outcome, device, IP address and timestamp. For `session_revoke`, label the
initiating device **Revoked from**. The event does not identify the device that lost access.
Translate the [`unconfirmed` sign-out outcome](08-security.md#sign-out) as “Session revocation could
not be confirmed.” Show **No recent security activity** for an empty list. On a loading failure,
show an inline error with **Try again** for activity alone. Keep session management usable.

Render the latest server result directly on initial load and each refresh, including an empty list
or an error. A
[refresh after a cookie change](https://nextjs.org/docs/app/api-reference/functions/cookies) can
preserve the mounted panel, so avoid copying server data into
[initial state](https://react.dev/reference/react/useState) or synchronizing it with an effect. Keep
the existing Suspense boundary and session check.

Associate each retry's pending state and result with the failed request it retries. On success, show
the returned activity. On failure, keep the error and enable **Try again**. A new server result
supersedes any earlier retry immediately. If the refresh fails, allow a new retry even while the old
one is pending. The old retry must never replace the new error or clear the busy indicator for a
newer retry.

In both lists, show [device labels](08-security.md#user-agent-privacy) such as `Chrome on Windows`.
Show **Unknown device** when identification fails and **Unavailable** for a missing IP address.
Display sign-in, expiry and event times in UTC regardless of workspace preferences. Use
[Timestamp](https://astryx.atmeta.com/components/Timestamp) with `format="date_time"`,
`timezoneID="UTC"`, `isTimezoneShown` and `hasTooltip={false}`.

### Authentication forms

During sign-in, registration, recovery, email changes, reauthentication and display-name saves,
disable the submitted fields and block duplicate submissions, resends and changes of intent while
the request is pending. Keep [reauthentication cancellation](#reauthentication-prompt) available. On
a confirmed failure, preserve non-sensitive drafts, explain the problem and allow a deliberate retry
when permitted. Never overwrite newer edits with a delayed response.

Use Astryx `TextInput` error status to
[associate errors with their fields](https://www.w3.org/WAI/tutorials/forms/notifications/). Clear
obsolete validation errors and save confirmations when the corresponding value changes. Keep
applicable rate limits, service failures and uncertain outcomes visible independently of field
validation.

Keep the general [status region](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22) in a stable
part of the card outside the changing form. Mount `Text as="div"` with `role="status"` before the
first message. Keep that same element through the outcome screen. Render plain text or the
[warning banner](#notifications-and-errors) inside it without a second live region.

An authenticated email change can replace the entire card when the session ends. If confirmation is
uncertain, focus **Email change interrupted** in the replacement card and mount its status region
empty before inserting the warning. Keep the reconciliation actions outside that region.

### Authentication entry

Use the centered [Login Card] for email and OTP entry. Add [Form Wizard] progress for recovery and
onboarding. Show only the current step's inputs. Keep completed credentials out of summaries.

Center the existing `Card` and `Stepper` layout with `VStack` spacing and minimum height. Use
[FormLayout](https://astryx.atmeta.com/components/FormLayout) inside native forms. Set
[`noValidate`](https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Constraint_validation) on
every OTP form, including fresh authentication, so translated validation errors can appear.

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

If the result of final sign-in or registration verification is uncertain, clear credentials, stop
the resend countdown and replace the form with the corresponding interruption warning and **Check
session**. Focus the outcome heading. Guard the submit handler against [implicit submission]. Only
deliberate [button activation](https://www.w3.org/WAI/ARIA/apg/patterns/button/) starts the session
check from this screen.

[implicit submission]:
  https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#implicit-submission

Route incomplete users to `/onboarding` first. Prefill any saved [display name](#display-name) and
allow reconfirmation. Resume [recovery code setup](#recovery-code-setup) for regular users. Keep
sign-out, necessary reauthentication, repair and accessibility controls available. After completion,
continue to the [authorized destination](08-security.md#session-navigation-and-privacy). For
authenticated visits to sign-in or a confirmed switch, resume onboarding or open All projects. After
confirmed sign-out return to sign-in. Never reuse another account's destination.

### OTP resend

Use one labelled Astryx [TextInput](https://astryx.atmeta.com/components/TextInput) without custom
OTP styling. Set `type="text"`, `htmlName="code"`, `inputMode="numeric"`,
`autoComplete="one-time-code"`, `isRequired`, `hasAutoCorrect={false}` and `hasSpellCheck={false}`.
Share one module-level `configureOtpInput(input: HTMLInputElement | null)` callback ref across all
OTP flows. Return on null. Set
[`input.maxLength = 6`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/maxLength)
and `input.required = true` on the native input. Validate exactly six ASCII digits independently on
the client and server. Preserve leading zeros and allow
[whole-code paste and autofill](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html).
Support keyboard submission, visible focus and associated errors. Never auto-submit or auto-resend.
Changing email or intent clears local verification state only. Clear the previous input on accepted
resend. Keep codes and addresses out of URLs, diagnostics, persistent browser storage and cross-tab
messages.

Use the field's error `status` only for invalid format or an explicitly rejected OTP. Clear it on
edit, accepted resend or step change. Keep rate limits, outages and resend notices separate. Never
repeat a field error in the general status region or identify which credential failed in an
ambiguous recovery failure.

Show the remaining [resend cooldown](08-security.md#otp-rate-limits) in seconds. Disable resend
during the countdown. Announce resend availability without announcing every second.

Track resend and verification restrictions independently. A resend countdown alone never blocks
verification. For HTTP 429, honor the server's
[`Retry-After`](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3) deadline for the
affected operation. Editing, local validation and unrelated actions must preserve the warning and
deadline. Clear the warning at expiry without retrying or clearing other active restrictions.

During sign-in and registration, keep active deadlines in memory by
[normalized address](08-security.md#otp-rate-limits) across edits and changes of intent. Returning
to an address restores only its remaining wait. Keep warnings stable and show the changing send
countdown on the button outside the live region.

Translate [sign-in responses](03-architecture.md#sign-in-contracts) with next-intl. Use plural forms
for the remaining seconds.

| Situation              | English message                                                         |
| ---------------------- | ----------------------------------------------------------------------- |
| Accepted or suppressed | If this address is eligible, you’ll receive a sign-in code shortly.     |
| Invalid email          | Enter a valid email address.                                            |
| Invalid code format    | Enter the six-digit code.                                               |
| Verification rejected  | This code is invalid or has expired.                                    |
| Send limited           | Too many requests. Please wait before requesting another code.          |
| Verification limited   | Too many attempts. Please wait before trying again.                     |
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

Keep the profile `Card` and use `FormLayout` with a labelled `TextInput` and explicit saving. Place
the [avatar](#avatars) and email in an `HStack` with a flexible `StackItem` for long addresses.
Apply the [unsaved changes guard](#shared-interface-states) during onboarding and profile editing.

Trim surrounding whitespace and require 1–100 characters. Support Unicode, including Hebrew. Allow
duplicates and the literal name `User`.

### Avatars

Use [Astryx Avatar](https://astryx.atmeta.com/components/Avatar) with the display name, `size="lg"`
and the standard Neutral background for all users. Use its built-in Unicode initials and fallback
icon. In onboarding and profile settings, the labelled name field identifies the user. Keep the
preview decorative with `aria-hidden="true"` and `tooltip={false}`. Use no uploads or external
avatar services.

### Recovery code setup

After the [display name](#display-name) step, explain
[recovery codes](08-security.md#regular-user-recovery) and require **Generate codes** for regular
users without a set. Show each set once. Require **I've saved my codes** to finish onboarding. If a
complete set already exists when setup resumes, offer **I have my codes** or **Replace codes**. Skip
this step and hide regeneration for the application owner.

Use **Replace codes** to open the same confirmation in setup and at `/settings/security`. Capture
the [set version](03-architecture.md#recovery-code-contracts) when opening confirmation. Preserve it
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

Use a labelled, read-only [TextArea](https://astryx.atmeta.com/components/TextArea) with ten rows,
standard wrapping and no custom styling. Disable autocomplete and spell checking. Select all on
keyboard focus. Keep individual codes distinguishable on narrow screens. Preserve exactly one code
per line when copying or downloading, regardless of visual wrapping.

For every set, provide explicit **Copy** and **Download** actions. Keep manual selection available
when [clipboard access](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText) fails.
Download plain text as `taskimum-recovery-codes.txt` with no email or account identifiers. Never
overwrite the clipboard automatically or persist codes in browser storage. Clear the display on
exit, sign-out or account change. Prevent redisplay through reload, browser history and back/forward
cache restoration.

### Recovery completion

For recovery and email changes, capture both
[normalized addresses](08-security.md#email-normalization) at submission. Use that pair for
verification, resends and confirmation. Clear the OTP and any saved recovery code on step changes.

When current-email verification returns HTTP 429, a server error or no response, the server may have
[consumed the code](08-security.md#identity-changes) before issuing the next one. Clear the current
code and remove **Verify**. Keep both addresses and the independent send and verification deadlines.
Offer **Resend code** for the current address as soon as sending is allowed. Require a fresh entry
before verification can resume.

For [regular recovery](08-security.md#regular-user-recovery), collect the original email, saved code
and proposed replacement address. Clear the submitted saved code even on failure or interruption.
Require the user to type or paste the same code again alongside the replacement email OTP at final
confirmation.

If the initial recovery OTP request loses its response, stay on the details step and keep both
addresses. Allow a deliberate retry subject to the [cooldown](#otp-resend). Never resend
automatically. If final confirmation may have changed the account, remove the active form and show
the uncertain change warning and reconciliation actions below.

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

Show the application version and separate frontend and backend commit IDs from each deployed
component's [build information](03-architecture.md#build-identification). Provide a copy button for
each available value. Display and copy only the first 12 characters of each commit SHA. For a
missing commit, show **Unavailable** and omit its copy button.

### Administration Registration page

Show the saved [registration mode](08-security.md#registration) in an Astryx `RadioList`. Describe
both options. **Open** allows new accounts. **Disabled** immediately blocks new and pending
registrations when saved. Existing users can sign in under either mode.

Use **Save changes** and **Cancel**. Protect unsaved selections with the
[navigation guard](#shared-interface-states). **Cancel** restores the saved mode. After
[reauthentication](#reauthentication-prompt), keep the selection and require another explicit **Save
changes**.

On a mode conflict (HTTP 409), preserve the selection, explain the conflict and show the current
saved mode. Never retry the save automatically.

## Styles

Use standard [Astryx Neutral](#theme-registration) colors, accent, Figtree typography, spacing,
component density and focus indicators. Use Astryx components, responsive props and tokens without a
custom theme extension. Reserve plain CSS for an approved product or accessibility need that Astryx
cannot meet. Follow the [Astryx workflow](11-ai-agents.md#astryx-workflow) for exceptions. Use
logical properties for right-to-left layouts. Follow the
[internationalization settings](04-configuration.md#internationalization) and introduce a language
selector with the second supported language.

Import [globals.css](../../apps/web/src/styles/globals.css) in both `app/layout.tsx` and
`app/global-error.tsx` because the
[global error screen](https://nextjs.org/docs/app/api-reference/file-conventions/error#global-error)
replaces the root layout. Keep only these imports in the stylesheet, in this order.

```css
@import "@astryxdesign/core/reset.css";
@import "@astryxdesign/core/astryx.css";
```

Let Astryx order its cascade layers.

### Theme registration

From `apps/web`, run `pnpm exec astryx theme add neutral` to register the installed
[Neutral theme](https://astryx.atmeta.com/docs/theme). Use the generated
`apps/web/src/astryx-themes.ts` as the single source for the built theme, stylesheet and fonts.

Commit the module exactly as generated and regenerate it through the Astryx CLI. Apply the
[Biome exclusions](05-coding-conventions.md#biome-file-scope) and add
`apps/web/src/astryx-themes.ts` to `ignorePaths` in `cspell.config.jsonc` under the
[generated-file policy](10-development-workflow.md#spell-checking). Keep TypeScript checks enabled.
Verify that saving and running checks leave the file unchanged and Astryx recognizes both CSS
imports.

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

Use [Astryx layout components](https://astryx.atmeta.com/docs/layout) inside `AppFrame`. Keep the
`AppShell` main landmark and skip link. Set `mobileNav={false}` to allow the header to wrap until
[sidebar and mobile navigation](#navigation-and-discovery) arrive in M2.

Use [TopNav](https://astryx.atmeta.com/components/TopNav) with standard Astryx typography, spacing
and logo styling. Give `TopNavHeading` the Taskimum name, a `NavIcon` with the decorative built-in
`check` icon and only `headingHref="/"` so the logo and name share one link. Keep the labelled
appearance `SegmentedControl` and the [save warning](#appearance-preferences).

Prefer `HStack` and `VStack` for rows and columns, `Grid` for responsive grids and `Section` for
content groups. Use `Heading` with the correct level and `Text` with `as="p"` for paragraphs. Verify
heading order and a single main landmark. Preserve error alerts and hide decorative art from
assistive technologies. Retain native elements where needed for semantics.

Keep the standard `AppShell` [skip link](https://www.w3.org/WAI/WCAG22/Techniques/general/G1). It
must show keyboard focus, move focus to main on activation and let the next Tab reach a visibly
focused control. Ordinary non-interactive content needs no outline around the entire page.
Independently scrollable regions must have
[identifiable keyboard focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html),
including immediately after a skip. Resolve any failure before acceptance. Accessibility takes
priority over the Doctor target. Follow the [exception process](11-ai-agents.md#astryx-workflow) if
a conflict remains.

### All projects empty state

Keep authentication and workspace loading in the All projects Server Component. Preserve the
workspace and account controls. Use a labelled `VStack` section with `gap={6}`, `padding={4}` and
the standard theme. Stretch the workspace stack so long names wrap. Keep the settings link at
`width="fit-content"`.

Use [EmptyState](https://astryx.atmeta.com/components/EmptyState) at `headingLevel={2}` below the
page's level-one heading. Keep the translated title and description. Add project creation in M2.

Follow the [icon policy](#icons). If no built-in icon fits, render Lucide `ListChecks` inside Astryx
`Icon` in a small
[Client Component](https://nextjs.org/docs/app/api-reference/directives/use-client) so the component
reference stays on the client. Use the decorative icon slot.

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

Conceal sensitive views before suspension using [`pagehide`](https://web.dev/articles/bfcache). On
restoration from the back/forward cache, use `pageshow` to revalidate the browser's actual
credential before revealing any private content. Keep it hidden throughout reconciliation, even
during an outage. Never renew or poll as part of restoration.

#### Authentication boundary

Use [Section](https://astryx.atmeta.com/components/Section) with `ref={container}`, `height="100%"`,
`hidden={hidden}`, `padding={0}` and `variant="transparent"`. Keep the session readiness check.
Capture focus before concealment and set the DOM element's `hidden` property immediately through the
ref, before waiting for React or session verification.

While awaiting [initial verification](03-architecture.md#cross-tab-authentication), show **Checking
session…** in the existing localized status region without account details. Replace it with the
private view on confirmation or the retry panel on failure.

On a server page load failure, **Try again** reloads the page. During a temporary verification
outage, keep ordinary drafts mounted and hidden. Close private dialogs and overlays so
[modal behavior](https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal)
cannot block recovery. **Try again** uses the existing
[session coordinator](03-architecture.md#browser-session-renewal) for read-only verification without
reloading. Respect its cooldown and request limits. Keep back/forward cache restoration separate.
Never automatically reopen dismissed dialogs or replay interrupted writes.

Reveal drafts only after confirming the same session.
[Restore focus](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) with `preventScroll: true`
only if the target is still available and the user has not moved focus elsewhere. Use a visible
alternative such as **Try again** when the original target is unavailable. On invalidation or
account switch, close dialogs, discard previous-account state, confirmations and focus references,
then redirect.

#### Sign-out outcomes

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
