# Architecture and quality

## Current boundaries

- Single and bulk Task mutations share field, membership and subtree rules.
  Subtree collection is linear in the task and root counts, including overlapping
  selections. Archive, restore, move, delete and template capture reuse it.
- Reducers and commands are split by domain ownership. Storage shape validation
  is separate from version migration and persistence.
- Tracked edits prepare activity and automation before committing one Workspace
  snapshot. Rule definitions are indexed once per transaction; each event
  evaluates eligible conditions against its pre-action snapshot, and the
  action budget bounds cascades.
- Manual Room preview authenticates every cached and downloaded packet. See
  [ADR 0001](adr/0001-authenticated-room-cache.md).
- Typed command outcomes distinguish accepted edits from rejected writes. Forms
  and bulk actions retain drafts and selections on rejection. Task text editing
  owns drafts independently of views and clears only the saved field.
- Board owns drag/drop, feedback, keyboard focus and Undo. A reversal is a new
  tracked edit, valid only against the exact committed Workspace snapshot. Any
  later Workspace mutation expires it; view changes do not. Recurrence and
  automation in either direction suppress reversal.
- Gantt owns schedule drafts, analysis controls and critical-task selection.
  Workweek and excluded dates come directly from persisted preferences.
- All views share one filtered/sorted Task set. Project, list and parent
  lookups use one index; only the active projection runs. Table/Timeline
  summaries use the same entries as Task details. Relative reorder controls
  render destinations on demand and restore focus after a successful edit.
- Bulk selection owns visible IDs, archived selection, delete confirmation and
  clearing selection only after an accepted command. Bulk edit controls own
  their form drafts and accept only the bulk command interface.
- Automation condition and action controls share option generation and reject
  unlisted selections; editor labels reference stable automation IDs.
- View preferences own per-view filters, saved sets, custom filter drafts and
  explicit user-event persistence. React render/updater callbacks stay pure.

## Static checks

All 32 rules initially disabled during the Cloudflare Oxlint migration are
enabled for production and tests. Narrow inline exceptions are retained for
runtime DOM and ciphertext checks, untrusted storage inputs and null-prototype
register dictionaries. Malformed-input tests use explicit TypeScript
expectations instead of unsafe fixture casts. TypeScript build and behavioral
verification remain separate checks.

## Workspace and regression coverage

Task details bring together the text, checklist, time, relationship and custom
field editors. Section navigation keeps drafts mounted. The project tree,
active task view and task details share the same selection.

For the consolidation results and keyboard and viewport checks, see
[#108](https://github.com/ysoktar/uduzgak/issues/108) and
[#105](https://github.com/ysoktar/uduzgak/issues/105). Use the
[browser journeys](../.cursor/skills/verify-uduzgak/features/README.md)
to check current behavior. A passing journey covers its fixture and browser.
