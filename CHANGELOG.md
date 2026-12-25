# Changelog

## Unreleased

### Added

- View the All projects empty state and switch between system, light and dark appearance.
- Return to projects from a missing page or retry a page that failed to load.

### Changed

- API startup requires two independent OTP secrets and a matching database fingerprint. On new
  installations,
  [configure the keys](docs/planning/04-configuration.md#authentication-configuration) and run
  `pnpm auth:init` after migrations and permissions. Use `pnpm auth:init:test` for a new test
  installation.
