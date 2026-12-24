# Product vision and MVP scope

## Primary audience

Taskimum is a simple, self-hostable, open-source application for **individuals and small teams** to
organize projects, tasks and knowledge.

Prioritize personal use by the maintainer. Public adoption is not a project goal.

## Product direction

Design for general-purpose project management. Keep software development and AI capabilities
optional. People should be able to manage everyday projects without seeing unrelated repository or
agent settings.

Use a software rewrite and the development of Taskimum itself as early personal use cases. Support
external coding agents through explicit delegated access without tying the application to an AI
provider. Keep everyday use local without mandatory paid services or public hosting.

The MVP starts with a personal workspace for each account. Team collaboration follows the MVP.
Invitation-only account registration in M8 is distinct from inviting people into a shared workspace.

## Product design principles

| Principle              | How it guides decisions                                            |
| ---------------------- | ------------------------------------------------------------------ |
| Simplicity             | Minimize the effort needed for frequent actions.                   |
| Progressive disclosure | Show advanced controls when they become relevant.                  |
| Sensible defaults      | Let people start work without extensive setup.                     |
| Consistency            | Make similar actions behave the same across the application.       |
| Predictability         | Avoid surprising changes, automatic actions and side effects.      |
| Data ownership         | Give users control of their data and a way to export it.           |
| Privacy by default     | Minimize data collection and communication with external services. |
| Accessibility          | Support keyboard navigation and assistive technologies.            |
| Recoverability         | Prefer reversible actions and guard against accidental data loss.  |
| Performance            | Keep everyday interactions fast as projects grow.                  |
| Optional complexity    | Keep development integrations and AI optional.                     |
| Maintainability        | Favor straightforward solutions a small team can maintain.         |

## Primary user workflows

These workflows span the [MVP milestones](12-implementation-plan.md#product-milestones).

| Workflow             | User goal                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Getting started      | Sign in and receive a personal workspace automatically.                                                             |
| Organizing projects  | Create and manage independent projects.                                                                             |
| Capturing work       | Open a project, enter only a task title and save. Apply the [task defaults](06-product-requirements.md#task-model). |
| Planning work        | Add descriptions, priorities, dates and relationships.                                                              |
| Daily work           | Find relevant tasks, update progress and complete work.                                                             |
| Reviewing progress   | See completed, overdue and outstanding work.                                                                        |
| Managing knowledge   | Record ideas, write documents and organize milestones.                                                              |
| Software development | Optionally associate repositories with projects and tasks.                                                          |
| AI assistance        | Optionally delegate specific permitted actions to external agents.                                                  |
| Housekeeping         | Archive, restore or delete items where supported.                                                                   |

## First usable version through M3

| Area             | Functionality                                                                                                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Email OTP, [recovery codes](08-security.md#regular-user-recovery), sessions, sign-out and [personal security activity](07-ui-ux.md#personal-security-activity) |
| Workspace        | Automatic personal workspace                                                                                                                                   |
| Projects         | Create, update, archive, restore and delete                                                                                                                    |
| Tasks            | Create, view, update, archive, restore and delete                                                                                                              |
| Task properties  | Title, description, status, type, priority                                                                                                                     |
| Task identifiers | Human-readable project-based identifiers                                                                                                                       |
| Rich text        | Basic Lexical editor                                                                                                                                           |
| Navigation       | Sidebar, project navigation                                                                                                                                    |
| Task view        | List                                                                                                                                                           |
| Search           | Task identifier and title                                                                                                                                      |
| Filtering        | Status, type and priority                                                                                                                                      |
| Settings         | Basic account and project settings                                                                                                                             |
| Security         | Authentication and authorization foundation                                                                                                                    |

## Complete MVP through M9

Add organization, project knowledge, MCP, additional views and authentication enhancements in the
[milestone sequence](12-implementation-plan.md). Keep the first release simple. Selecting a future
technology never requires installing it in advance.

## Release stages

| Stage                | When     | Outcome                                            |
| -------------------- | -------- | -------------------------------------------------- |
| Foundation           | M0       | Working technical infrastructure                   |
| First usable version | M3       | Begin managing real projects                       |
| Complete MVP         | M9       | All approved MVP features and success criteria met |
| Stable release       | After M9 | Ready for dependable public use                    |

Follow the [versioning policy](10-development-workflow.md#version-control) starting at `0.1.0`. Use
`0.x.x` throughout MVP development. Choose release numbers independently of milestone numbers.

Release `1.0.0` only after a separate stability review covers security, compatibility, migrations,
recovery, documentation and upgrade procedures. Include the
[long-term support review](deferred-decisions.md#open-planning-questions). Team collaboration is
optional for `1.0.0`.

## Success criteria

### M3 first usable version

- Before storing real project data, resolve the
  [migration strategy](deferred-decisions.md#deferred-decisions) (DEF-038) and pass the
  [M3 recovery test](09-testing.md#m3-recovery-test).
- Manage Taskimum’s own development in Taskimum.
- Create a task with only a title. Find, update, complete, archive and restore tasks.
- Preserve data across sessions and server restarts.
- Prevent users from accessing another user’s workspace.
- Pass automated tests for core workflows.
- Have no known critical security issues or known data-loss issues.

### M9 complete MVP

- Implement and test all approved MVP features.
- Use Taskimum for real projects for at least four weeks.
- Verify core workflows on desktop, tablet and mobile.
- Complete accessibility and security reviews.
- Verify backup and recovery procedures.
- Complete installation and configuration documentation.
- Have no known critical or high-severity security vulnerabilities and no unresolved
  release-blocking defects.
- Verify that Taskimum works without paid services or AI integrations.

## MVP non-goals

These boundaries apply through M9. Reconsider them afterward based on actual use.

| Outside the MVP                | Reason                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| Enterprise management          | Keep permissions, compliance and administration simple.                                   |
| Team collaboration             | Shared access requires additional authorization and sharing rules.                        |
| Native desktop and mobile apps | Focus on one responsive web application.                                                  |
| Offline-first synchronization  | Avoid managing conflicting edits across disconnected devices.                             |
| Real-time collaboration        | Limit infrastructure and concurrency requirements.                                        |
| Plugin marketplace             | Avoid the security and maintenance burden of distributing third-party code.               |
| Built-in AI models             | Preserve optional external agent access without hosting models or adding inference costs. |
| Extensive customization        | Keep core workflows predictable and consistent.                                           |
| Billing and subscriptions      | The MVP has no monetization requirement.                                                  |
| Managed cloud hosting service  | Focus on personal use and self-hosting.                                                   |

## Post-MVP possibilities

| Category         | Deferred functionality                                         |
| ---------------- | -------------------------------------------------------------- |
| GitHub           | GitHub App integration, PRs, commits, CI checks, webhooks      |
| Automation       | Rules, triggers, conditions, actions                           |
| Collaboration    | Multiple workspaces, workspace invitations, roles, assignments |
| Planning         | Roadmap, timeline, calendar, Gantt                             |
| Analytics        | Historical insights, cycle time, lead time                     |
| Customization    | Custom task types, statuses, fields and saved views            |
| Communication    | Notifications, mentions, threaded comments                     |
| Files            | Attachments, image uploads, object storage                     |
| Real-time        | Socket.IO, live updates, presence                              |
| Advanced AI      | Autonomous agents, MCP resources and prompts                   |
| Search           | Global search and command palette                              |
| Distribution     | Docker images, deployment and self-hosting packages            |
| Interoperability | Advanced import/export and external synchronization            |

Prioritize these candidates based on actual use.
