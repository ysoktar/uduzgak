# Contributing

## Workflow

- Work in the `ysoktar/uduzgak` fork; do not modify the ROGOYATO upstream.
- Use one focused issue and PR for a coherent change. Keep unfinished work draft.
  Use `Closes #N` only when the issue is resolved. Record actual verification and
  any remaining risks in the PR.
- Prefer deletion of dead code and overlapping tests to new wrappers and
  implementation-detail assertions. Preserve unique behavior and security checks.
- Keep product capabilities in [FEATURES.md](FEATURES.md), durable design decisions
  in [docs/adr/](docs/adr/) and operational instructions near their owner.
  Git and PR history hold implementation checkpoints.

See the [skill references](docs/skills/README.md) for code review, architecture,
interface design and verification guidance.

## Workspace navigation

`WorkspaceSectionNavigation` reads the local fragment and marks the selected
screen. Keep the section IDs and the sibling visibility rules in `styles.css`
in sync. All editors stay mounted so switching screens preserves drafts.
Task subanchors such as project management must continue to select Tasks.
Exercise direct reload and browser history in Chromium when changing navigation.

## Engineering boundaries

- Domain functions are pure and own validation. Inject IDs and timestamps at the
  command boundary; do not depend on browser APIs in domain code.
- Workspace commands prepare a complete edit, including activity and bounded
  automation, before the Store publishes it. Persistence failure must leave the
  old Workspace intact. Derived reports, forecasts and relationship summaries
  are not stored as duplicate state.
- Keep Workspace and view preferences independent. Preserve existing
  `workspace-app.*` keys and version-1 compatibility; optional fields require
  well-defined defaults and validation, not arbitrary version bumps.
- Invalid durable data must be rejected without silently resetting it. Backups
  validate before replacing data; migrations advance sequentially and reject
  unsupported versions. Invalid or stale view preferences degrade safely.
- Area/List deletion retains Projects/Tasks respectively and clears their
  assignments. Project deletion removes only owned data and referencing edges.
  Subtask hierarchy must stay within a Project, reject cycles and move/archive/
  delete with its parent. Archive preserves identity and relationships.
- Templates and duplicates create fresh identities. Templates omit placement
  metadata, dated/assignment data and remote references; duplicates do not
  copy child Tasks or Workspace relationships. Neither copies time tracking,
  attachment metadata or Goal links.
- Use immutable IDs for relations, options and assignments. Custom field type
  changes clear incompatible values rather than coercing; formulas are derived.
  Stale filter/sort references must not hide Tasks.
- A Task with both schedule dates must have start on or before due. Recurrence
  requires a due date. Checklist, timers, activity and relationship changes
  retain their owning Task/Workspace semantics.
- UI modules own cohesive interactions, not entire root state. Keep the same
  filtered Task set across views; compute only the active projection. Retain
  drafts on failed edits and report command outcomes truthfully.
- Room credentials and encryption secrets stay out of Workspace backups, URLs,
  logs and durable plaintext storage. Remote preview requires authenticated
  ciphertext and successful download; no automatic upload or Apply.
- Independent source, terminology and visual assets only. Review third-party
  licenses before introducing dependencies or releasing.

## Verification

Read [docs/LOCAL_VERIFICATION.md](docs/LOCAL_VERIFICATION.md). Run the smallest
checks that cover the change, then the applicable lint/build and regression
gate. Use real browser journeys for interaction and persistence claims. Keep
tests at public seams; remove redundant checks only after preserving distinct
behavioral coverage. Never weaken a failing check to conceal a defect.

Use the [browser verification guide](.cursor/skills/verify-uduzgak/SKILL.md)
for reproducible runtime evidence. Update its feature map only when behavior
or verification requirements change.
