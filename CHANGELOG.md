# Changelog

## Unreleased

### Added

- Application owners can review build information and open or disable registration in
  Administration. Existing users can still sign in when registration is disabled.
- Review your latest 10 security events under Settings → Security.
- Open your personal workspace settings from All projects. Rename your workspace, change its time
  zone and review conflicting edits before saving.
- Choose System, Light or Dark. Your browser remembers the choice across visits and sign-out.
- Return to projects from a missing page or retry a page that failed to load.
- Sign in with an emailed code or create an account when registration is open. Choose a display name
  and save recovery codes during setup.
- Review active sessions, revoke a session or sign out everywhere.
- Change your email address or recover your account with a recovery code. Application owners use
  `pnpm admin:recover` for account recovery.

### Changed

- The API removes expired authentication data at startup and every 24 hours per instance.
  `SECURITY_EVENT_RETENTION_DAYS` defaults to 30. Existing databases require the
  [registration deadline migration](docs/planning/10-development-workflow.md#registration-deadline-migration).
- The web app and API each accept an optional `GIT_COMMIT_SHA` for Administration → About.
- Taskimum now uses the standard Astryx Neutral appearance throughout the application.
- Unsaved profile, onboarding and workspace edits are protected when you leave. If a session check
  temporarily fails, retrying it preserves your draft when the same session returns.
- Workspace conflicts show both choices beside each affected field. Resolving a conflict returns
  keyboard focus to that field.
- API startup requires two independent OTP secrets and a matching database fingerprint. On new
  installations,
  [configure the keys](docs/planning/04-configuration.md#authentication-configuration) and run
  `pnpm auth:init` after migrations and permissions. Use `pnpm auth:init:test` for a new test
  installation.
- Before starting the API on an installation without an owner, set
  [`INITIAL_OWNER_EMAIL`](docs/planning/08-security.md#initial-application-owner). Set
  [`INITIAL_REGISTRATION_MODE`](docs/planning/08-security.md#registration) to `open` or `disabled`
  to control whether new users can register.

### Fixed

- Recent security activity now includes failed code checks and recorded rate limits when you verify
  your identity again while signed in.
- Opening a private page or returning to its tab keeps content hidden until a fresh check confirms
  the same session, even if the account changed while the page was loading.
- Recent security activity now shows the latest results after a page refresh, even if an earlier
  retry finishes later.
- Email changes now prompt for a fresh code if the current code may have been used before the next
  one could be sent.
- Recovery keeps the submitted email addresses through verification and requires you to re-enter
  your saved code. Interrupted sign-in and registration now offer a separate session check.
- Authentication forms keep rate-limit warnings visible through edits and clear outdated validation
  errors and display-name confirmations.
- Moving keyboard focus to the recovery codes in WebKit now selects all ten codes for copying.
