# Product requirements

## Workspaces and projects

Create one workspace per account with a generated ID, owner and timestamps. Default its name to
`Personal workspace` and allow renaming. Preserve capitalization. Workspace names may repeat.

For both workspace and project names, reject line breaks and control characters before trimming
surrounding whitespace. Require 1–100
[visible characters](03-architecture.md#workspace-and-project-names) after trimming. Allow Unicode,
including emoji. If a name exceeds either the byte or character limit, explain which limit was
exceeded. Never truncate it.

Apply the [single-owner rule](03-architecture.md#workspace-ownership) to personal and shared
workspaces. Support multiple workspace administrators and ownership transfer after the MVP. Allow
multiple projects. Leave additional workspaces, switching and team membership management for later.
When workspace deletion becomes available after the MVP, require the owner to permanently delete all
projects in the workspace first. Archived projects still count.

At registration, detect and validate the workspace
[time zone](03-architecture.md#workspace-time-zone) from the browser. Use `UTC` for missing or
unsupported values and for the [initial owner](08-security.md#initial-application-owner) created at
startup. Later browser time zone changes never override the saved setting. Only the workspace owner
can change it in workspace settings. Reject invalid manual changes with a validation message and
preserve the saved value.

Require a project name. On creation and rename, preserve the chosen capitalization. Project names
must be unique within each workspace independently of project keys. For comparison, normalize to
[Unicode NFC](https://www.unicode.org/reports/tr15/) and ignore case. Accents, punctuation and
internal spacing remain significant. Archived projects reserve their names so restoration cannot
cause a conflict. Permanent deletion releases the name. Different workspaces may use the same name.

Suggest a key from the project name without external dependencies or AI services. For one word, take
the first three English letters, or two if only two are available. For multiple words, take the
first English letter from each word that has one, up to 10 letters. If the result has fewer than two
letters, use `PRJ`. For a taken key, suggest successive numeric suffixes starting at `2` (for
example, `WEB2`, `WEB3`). Shorten the generated base only as needed to fit the suffix within 10
characters. Stop updating the suggestion once the user edits the key. Never shorten a manually
entered key.

If the key is taken at submission, reject creation with HTTP `409 Conflict`. Preserve all form
values, explain the conflict and suggest the next available key. Require confirmation before using
the alternative.

Allow editing the key during creation only. Convert English lowercase letters to uppercase during
input. Require a [project key](03-architecture.md#project-keys) of 2–10 characters from `A–Z` and
`0–9`, starting with a letter and unique within the workspace. Reserve each key permanently within
its workspace once the project is created. Status changes, archiving and permanent project deletion
never release it. Skip reserved keys in suggestions and reject manual reuse so references like
`PRX-42` can never point to another project in that workspace. Renaming preserves the key. Store
UUIDv7, current workspace, customizable
[project icon and color](03-architecture.md#project-icons-and-colors), creation, update and optional
archive timestamps.

Allow an optional [project description](03-architecture.md#project-descriptions) in multiline plain
text, including Unicode and emoji. Trim surrounding whitespace and preserve internal line breaks.
Limit the description to 2,000 visible characters and 32 KiB (32,768 UTF-8 bytes).

New projects start Active. The MVP uses four fixed
[project statuses](03-architecture.md#project-status) — Active, On hold, Completed and Canceled.
Track [completion and cancellation times](03-architecture.md#project-timestamps) for the current
status only. Status changes never cascade to tasks. Archiving hides projects from normal navigation
and makes them read-only. Restore existing status and data.

### Archived projects

Archived projects and their contents are read-only. Authorized users may view them and export
existing documents. Block edits through the UI, API and MCP until restoration. Allow project
restoration and [confirmed permanent project deletion](#permanent-project-deletion). Neither
archiving nor restoring a project changes the status, archive state or timestamps of the records it
contains.

### Permanent project deletion

Only the workspace owner may permanently delete an archived project. Require
[recent authentication](08-security.md#recent-authentication) in addition to typed confirmation.
Show exactly which project data will be lost, including all [documents](#documents),
[milestones](#milestones), tasks, subtasks and [ideas](#ideas). Include archived items. Require the
owner to type the project name to confirm. This
[single operation](03-architecture.md#permanent-project-deletion) deletes all project tasks, ideas,
milestones and documents without separate archiving or confirmation for each item.

### Repository references

Allow zero or more repository references per project, including non-GitHub URLs. Require a
user-defined display name and a [repository web URL](08-security.md#repository-url-validation) from
any provider. Optional repository descriptions follow the
[project description rules](#workspaces-and-projects). Reject oversized input without truncation.
The display name may differ from the external repository name. Reject
[duplicate repository URLs](03-architecture.md#project-repositories) within a project even when
names differ. Allow reuse across projects.

Trim surrounding whitespace and require 1–100 visible characters. Allow Unicode and emoji. Reject
line breaks and control characters. Preserve capitalization for display. Compare names
case-insensitively using NFC and require uniqueness within each project.

A task can reference multiple repositories in its project independently of labels. A repository can
serve multiple tasks. Repeating an assignment succeeds without changing timestamps or recording
activity. Removing an assignment preserves both the task and the repository reference. No repository
credentials, API calls or synchronization for references. Removing a reference requires
[confirmation](07-ui-ux.md#repository-reference-removal) and preserves all tasks. Allow
[automatic removal](03-architecture.md#repository-constraints-and-deletion) of assignments from
archived tasks while preserving their archive time, status and content. Manual edits remain blocked.
Neither reference removal nor project deletion modifies external repositories.

## Task model

Require a plain-text [task title](03-architecture.md#task-titles). Reject line breaks and control
characters. Trim surrounding whitespace, preserve internal spaces and require 1–255 visible
characters. Allow Unicode, emoji and duplicate titles. Reject titles exceeding either limit without
truncating them.

Use one task entity. Users can change the [type](03-architecture.md#task-types), status and priority
after creation using fixed options. General, Backlog and No priority are the defaults.

| Type           | Purpose                         | Example                        |
| -------------- | ------------------------------- | ------------------------------ |
| General        | General-purpose work            | Prepare release notes          |
| Feature        | New functionality               | Add price alerts               |
| Bug            | Incorrect behavior              | Fix incorrect prices           |
| Improvement    | Enhance existing functionality  | Improve search performance     |
| Research       | Investigation                   | Evaluate storage providers     |
| Documentation  | Written documentation           | Update API documentation       |
| Maintenance    | Routine upkeep                  | Update dependencies            |
| Refactoring    | Improve internal code structure | Simplify authentication module |
| Testing        | Testing and quality assurance   | Add integration tests          |
| Security       | Security-related work           | Review API permissions         |
| Design         | UI and UX design                | Design project dashboard       |
| Infrastructure | DevOps and environments         | Configure PostgreSQL backups   |

- [Statuses](03-architecture.md#task-status) — Backlog, Todo, In progress, In review, Done,
  Canceled. Keep uncommitted ideas for work distinguishable from ready work. No enforced
  transitions.
- [Priorities](03-architecture.md#task-priority) — Urgent, High, Medium, Low, No priority. Selecting
  No priority clears a previously assigned priority.
- The [due date](03-architecture.md#task-due-dates) is optional and date-only. Allow past dates.
  Apply the [overdue rule](#overdue-tasks).
- Within one project allow the [relationships](03-architecture.md#task-relationships) Related to,
  Blocks and Blocked by. Show inverse relationships. Allow users to explicitly replace Related to
  with a blocking relationship or vice versa without removing the link first. Never replace a
  relationship implicitly. Reject self-links, opposing blocking links and
  [blocking cycles](03-architecture.md#blocking-cycle-prevention). Preserve relationships when
  archiving or restoring either task. Apply the [active blocker rules](#active-blockers).

### Overdue tasks

For task displays, filters and overview counts, calculate overdue status dynamically. A task becomes
overdue at the start of the calendar day after its due date in the workspace time zone. Tasks
without a due date and tasks marked Done or Canceled are never overdue.

## Task behavior

Allow optional [Lexical task descriptions](03-architecture.md#task-descriptions) with paragraphs,
headings, blockquotes, ordered and unordered lists, links, inline code and code blocks. Support
bold, italic, underline and strikethrough. Defer images and attachments until after the MVP.

Allocate sequential numbers per project and never reuse deleted numbers. No cross-project moves in
MVP. Set [task timestamps](03-architecture.md#task-timestamps) automatically and update the
modification time on meaningful changes. Only Done counts as complete.

Assigning an existing label again succeeds and preserves the single assignment. Neither a repeated
assignment nor setting the current status again changes timestamps or creates an activity entry.

Support one level of [subtasks](03-architecture.md#subtask-storage). A parent must be a different
top-level task in the same project. Allow detaching a subtask to make it a regular task. A regular
task can become a subtask only if it has no children. Completion, archive and restore never cascade.
Deleting a parent detaches subtasks. Deleting a subtask leaves the parent intact. Hide archived
tasks by default and block manual edits until restored. Allow
[automatic detachment](03-architecture.md#subtask-storage) of an archived subtask only when its
parent is permanently deleted. The subtask stays archived. Require archiving and explicit
confirmation for individual task deletion. The
[project deletion exception](#permanent-project-deletion) applies only when deleting the entire
project.

- Allow multiple [standalone task links](03-architecture.md#standalone-task-links) with optional
  display names. Show the URL when no display name is supplied. Users can reorder and remove them.
  Archiving and restoring a task preserve its links and their order. Permanent task deletion removes
  its standalone links. Reject duplicate standalone URLs within a task even when display names
  differ. Allow reuse across tasks and repeated links in descriptions.
- [Project labels](03-architecture.md#project-labels) require 1–50 visible characters after trimming
  surrounding whitespace. Allow Unicode, emoji and internal spaces. Reject line breaks and control
  characters. Preserve capitalization for display. Enforce case-insensitive uniqueness within each
  project using NFC for comparison. Users may choose a color from the predefined palette or keep the
  default. Omit descriptions initially. Allow multiple labels per task. Renames appear on every
  assigned task. Require [confirmation](07-ui-ux.md#label-deletion) before deleting a label. Apply
  [automatic removal](03-architecture.md#label-constraints-and-deletion) to archived tasks as well.
  Preserve their `archived_at`, status and content. Manual label edits remain disabled on archived
  tasks.
- Board columns reflect status. Support both dragging between columns and changing status without
  dragging.

### Active blockers

A blocker is active only when it is unarchived and in Backlog, Todo, In progress or In review. Done,
Canceled, archived and permanently deleted tasks do not block work. Reopening or restoring a blocker
reactivates its existing dependencies when it meets these conditions again.

A task remains blocked while it has at least one active blocker. Blocking never changes status
automatically or restricts work.

### Subtask progress

Exclude archived and Canceled subtasks from both counts. Of the remaining subtasks, only Done counts
as completed. Show the completed count, total and percentage. Hide progress when no subtasks
qualify. Show 100% when all eligible subtasks are Done. Progress never changes the parent status
automatically.

### Task sorting

Default to most recently updated first. For creation time (`created_at`) and last update
(`updated_at`), start with newest first and allow oldest first. Break equal timestamps by
`task_number` in the same direction, highest first for newest first and lowest first for oldest
first.

For priority sorting, use Urgent, High, Medium, Low for highest first and Low, Medium, High, Urgent
for lowest first. Place No priority last in both directions.

When due date sorting is selected, default to earliest first and allow latest first. Sort by
calendar date regardless of status. Keep tasks without a due date last in both directions.

For both priority and due date sorting, break ties by `updated_at DESC`, then `task_number DESC`.
Apply the same rule within the undated group.

### Task search

Search within the current project. Match any part of a task title or the entire task identifier,
ignoring case. Treat search text literally, including `%` and `_`.

## Comments and activity

Use one timeline with All, Comments and Changes. Follow the
[comment permissions](08-security.md#comment-permissions).
[Permanent deletion](03-architecture.md#comment-deletion) removes the comment from the timeline
without a placeholder. Deleting one comment preserves the task, its modification time and existing
activity. Archiving a task preserves its comments. Restoring the task restores access to them.

For human and AI [comment bodies](03-architecture.md#task-comment-storage), trim surrounding
whitespace and require 1–10,000 visible characters and at most 128 KiB (131,072 UTF-8 bytes). Allow
multiline plain text, Unicode and emoji. Preserve internal line breaks. Display HTML and Markdown
literally. Reject empty, whitespace-only or oversized comments without truncation.

Show an edited indicator only after the content changes. Show the author for human comments. For
[AI comments](03-architecture.md#comment-authorship), identify both the named connection and the
responsible user. Record immutable activity for creation, changes to title, description, status,
type, priority, labels, repository assignments and removals, due date, milestone assignments and
subtask associations, archive and restore. Avoid per-keystroke history and event sourcing.

## Ideas

Each idea belongs to exactly one project and inherits its access permissions. Each idea can link to
zero or more tasks, and each task to zero or more ideas, within the same project. Allow each
[idea and task pair](03-architecture.md#idea-and-task-associations) only once. Removing an
association preserves both records. Archiving or restoring either record preserves the association.
Permanently deleting either record removes its associations and preserves the records on the other
side.

Require a title following the [task title rules](#task-model). Allow links in the optional
[description](03-architecture.md#idea-storage) and separate
[standalone links](03-architecture.md#standalone-idea-links). Apply the
[task link behavior](#task-model) per idea, independently of linked tasks. Reuse the task editor and
its supported Lexical formatting. Track timestamps and the
[original creator](03-architecture.md#idea-storage). Edits never change the creator. Creation grants
no additional permissions.

Statuses are New (default), Exploring, Planned and Rejected. Allow transitions between any two
statuses. Keep task and idea statuses independent. Archiving and restoring an idea preserve its
status.

### Idea archive and deletion

Archived ideas remain viewable until restored or explicitly deleted. Require restoration before
editing the title, description or status, managing links or manually changing task associations from
either side. Allow [automatic disassociation](03-architecture.md#idea-and-task-associations) when a
linked task is permanently deleted. Never delete ideas based on time in the archive.

Require archiving and explicit confirmation before permanently deleting an individual idea. Remove
its standalone links and task associations, preserving all linked tasks. The
[project deletion exception](#permanent-project-deletion) applies only when deleting the entire
project.

### Idea sorting

Show the most recently updated ideas first by default. Allow sorting by `updated_at` or
`created_at`, newest or oldest first. Break ties by `id` in the same direction as the selected
timestamp.

### Idea filters

Choose Active (non-archived, default) or Archived. Show all statuses by default. Allow multiple
statuses and show ideas matching any selected status within the chosen archive state. Store filters
in URL search parameters. **Clear filters** restores Active and all statuses. Changing or clearing
filters preserves the [selected sort](#idea-sorting).

### Idea search

Search only idea titles in the current project. Match any part of the title regardless of case and
treat special characters literally. Apply the selected [filters](#idea-filters) and preserve the
[sort order](#idea-sorting).

## Milestones

Each milestone belongs to exactly one project and inherits its permissions. Preserve the
[original creator](03-architecture.md#milestone-storage) through edits, status changes, archiving
and restoration. Creation grants no additional permissions. A project can have multiple milestones.
A milestone can have zero or more tasks, all from the same project.

Require a plain-text [milestone title](03-architecture.md#milestone-storage) using the
[task title rules](#task-model) with two exceptions for size and uniqueness. Keep 1–255 visible
characters. Limit both the trimmed title and its final case-insensitive comparison value to 2 KiB
(2,048 UTF-8 bytes) each. Reject either overflow without truncating. Titles must be unique within
each project regardless of case, including completed and canceled milestones. Different projects may
reuse titles.

Allow an optional [milestone description](03-architecture.md#milestone-storage) with the same
Lexical editor and [formatting options](#task-model) as tasks and ideas. Each task has at most one
milestone. Deleting a milestone
[detaches its tasks](03-architecture.md#milestone-assignment-storage), including archived tasks,
without deleting or restoring them.

### Milestone status transitions

Start Active. An Active milestone can be completed or canceled. Reopen a Completed or Canceled
milestone to Active before switching to the other final status.

Complete milestones manually. Record the
[current completion or cancellation time](03-architecture.md#milestone-status-timestamps)
automatically. Allow completion with unfinished tasks after a
[warning](07-ui-ux.md#milestone-completion-warning). Task progress never changes milestone status,
even when all tasks are Done. Completing or canceling a milestone leaves task statuses unchanged.

### Milestone archive and deletion

Allow manual archiving only for Completed or Canceled milestones. Archive and restore preserve
status and task assignments. Require restoration before editing milestone fields or reopening.
Require archiving and
[explicit confirmation](07-ui-ux.md#individual-milestone-deletion-confirmation) before individual
permanent deletion. The [project deletion exception](#permanent-project-deletion) still applies.
Never schedule automatic archiving or permanent deletion.

### Milestone assignments

Only Active, unarchived milestones in the same project accept new assignments. Reopen Completed or
Canceled milestones first, restoring them before reopening if archived. Existing assignments survive
status changes. A non-archived task may leave any milestone or move to an eligible one without
restoring or reopening the original milestone. Restore an archived task before manually changing its
assignment. Permanently deleting a task automatically removes its assignment.

### Milestone progress

Count each directly assigned task or subtask once. A parent assignment never includes its subtasks
automatically. Exclude archived and Canceled tasks from both counts. Of the remaining tasks, only
Done counts as completed. Show the completed count, total and percentage. Hide the percentage when
no tasks qualify. Trigger the [completion warning](07-ui-ux.md#milestone-completion-warning) only if
at least one eligible task is unfinished.

### Milestone target dates

Allow an optional calendar date, including past dates. An Active milestone becomes overdue at the
start of the next calendar day after its target date in the workspace time zone. Completed, Canceled
and undated milestones are never overdue.

If a task is due after its milestone target date,
[warn the user](07-ui-ux.md#milestone-scheduling-warning) without blocking assignment or date edits.
Never adjust either date automatically.

Progress equals Done tasks divided by applicable tasks, excluding archived and canceled tasks from
both counts. Six done, three unfinished and one canceled gives 6/9, about 67%. Show `0 tasks` for an
empty set.

### Milestone sorting

Default to [overdue milestones](#milestone-target-dates) first, then the remaining milestones, with
earliest target dates first within each group. Allow ascending and descending sorts by
`target_date`, `created_at` and `updated_at`. For target date sorting, put undated milestones last
in both directions. Break ties by `id`, including within the undated group.

### Milestone filters

Default to Active, Unarchived and All (no overdue restriction). Match any selected status (Active,
Completed or Canceled) and apply the archive state (Unarchived or Archived) and
[overdue filter](#milestone-target-dates) (All or Overdue only) together. Store filters in URL
search parameters. Changing or clearing filters preserves the [selected sort](#milestone-sorting).

### Milestone search

Search only milestone titles in the current project. Match any part of a title regardless of case
and treat special characters literally. Apply the selected [filters](#milestone-filters) and
preserve the [sort order](#milestone-sorting).

## Documents

Each document belongs to exactly one project and inherits its permissions. Track the
[creator and last editor](03-architecture.md#document-storage) without granting either additional
permissions. Omit full edit history from the MVP. The MVP has no per-document access settings,
private documents within shared projects or public sharing links.

Use a flat list without folders or nesting. Default to non-archived documents ordered by latest
update, with descending ID as the tie-breaker. Also offer creation date and alphabetical title
sorting. Search titles by case-insensitive substring using the [shared search rules](#idea-search).

Use the [task description formatting options](#task-model). Allow title-only creation and clearing
all content. Apply the [document size limits](03-architecture.md#document-size-limits) to edits and
imported content. Store [Lexical content](03-architecture.md#document-storage) in PostgreSQL and
support Markdown import and export. No status, priority or due date.

Support archiving individual documents independently of the project. Archived documents are
read-only until restored. Require archiving and explicit confirmation before individual permanent
deletion. The [project deletion exception](#permanent-project-deletion) applies.

Require a plain-text title using the [milestone title validation rules](#milestones), including
1–255 visible characters and a 2 KiB limit on both the trimmed title and its comparison value.
Document titles must be unique among documents in the same project regardless of case, including
archived documents. Allow reuse across projects.

### Markdown transfer

Import one UTF-8 `.md` or `.markdown` file at a time, up to 512 KiB (524,288 bytes) before
conversion. Apply the [document limits](03-architecture.md#document-size-limits) independently after
conversion. Use [`@lexical/markdown`](https://lexical.dev/docs/packages/lexical-markdown) for both
directions. Export UTF-8 Markdown using a sanitized document title and the `.md` extension. Warn
before a conversion that may lose unsupported formatting, including underline on export. Preserve
the original document.

### Markdown import titles

An import creates a new document. Apply the [document title rules](#documents) and recheck
uniqueness when saving through the [database constraint](03-architecture.md#document-storage). If
another document has claimed the title, require the user to choose a different title. Never rename
automatically or overwrite an existing document.
