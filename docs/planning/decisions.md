# Planning policy

Maintain one current specification per topic in the [planning index](../README.md). Follow the
[agent instructions](../../AGENTS.md) for approvals and updates. Keep proposals in conversation.
Track unresolved issues in [open decisions](deferred-decisions.md) until resolved.

Follow the [project cost policy](../../AGENTS.md#cost-policy) when evaluating tools, dependencies
and infrastructure.

## Dependency selection

Choose or refresh versions at first use. Start with the newest stable release eligible under the
[workspace safeguards](04-configuration.md#workspace-toolchain). Use the latest LTS for Node.js.
Check official releases, peer requirements and supported platforms. If the newest release is
blocked, explain why and obtain approval before substituting an older version or prerelease.

Use [caret ranges](https://github.com/npm/node-semver#caret-ranges-123-025-004) for direct registry
dependencies and devDependencies in every `package.json`. Require a specific blocker and approval
for any exception. Keep the shared lockfile and frozen CI installs for reproducible builds. Runtime
and package manager metadata follow the [toolchain rules](04-configuration.md#workspace-toolchain).

Before adopting any dependency, check active maintenance, deprecation and end-of-life notices,
security advisories and how maintainers handle vulnerabilities. Verify stack compatibility,
licensing and costs. Consider whether a simpler native solution meets the need. Avoid abandoned or
discontinued dependencies regardless of popularity.

## Engineering defaults

- Choose simple MVP solutions and prefer native capabilities. Introduce dependencies only when
  needed.
- Verify version compatibility before implementation. Document precise configuration, naming, paths
  and justified exceptions in the relevant specification.
- Use PlayRadix only to identify ideas. Assess each option independently for Taskimum.
- All settings are revisable. Follow the
  [review and approval process](../../AGENTS.md#scope-and-approval) whenever new evidence emerges.
  Obtain approval before material changes or implementation.
