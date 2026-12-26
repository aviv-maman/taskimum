# Changelog

## Unreleased

### Added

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

- Moving keyboard focus to the recovery codes in WebKit now selects all ten codes for copying.
