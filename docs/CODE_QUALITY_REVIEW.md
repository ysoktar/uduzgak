# Repository quality review

Baseline: `36aa495` (reviewed automation branch, PR #103). This quality pass targets the working clone only. The historical CI workflows are superseded by a single scoped verification workflow; upstream is untouched.

## Completed

- Domain workspace reducer split by action ownership; application commands split by command family. Public entry points preserved.
- Persistence document shape validation separated from storage and migration orchestration.
- Workspace metadata forms and their draft state separated from the root UI.
- Manual encrypted preview rejects unsafe URLs and discards stale replies when credentials change. Local staging follows current Workspace state instead of the initial snapshot.
- Reviewed automation structurally builds a typed action plan and rejects operations targeting archived Tasks.
- Removed 22 source-text CSS assertions across eight removed test files and two mixed suites. Behavioral and accessibility assertions remain. No numeric deletion target was used.
- Cloudflare Oxlint preset adoption and incremental rule migration: see `OXLINT_MIGRATION.md`.

## Remaining risks and work

- `App.tsx` still mixes task view orchestration, Gantt, board, list, and task editing. Split by cohesive interaction ownership rather than passing all root state down to new wrappers.
- The command error guard relies on a dynamic Proxy, a remaining exception to typed property access. Replace only with a typed boundary that preserves command error semantics.
- Durable register cache authentication is addressed in [ADR 0001](adr/0001-authenticated-room-cache.md). Remote preview remains manual and read-only; no Apply or automatic sync is introduced.
- Other lint exceptions are deliberate migration backlog, not suppressed findings to call a clean migration.
- Review remaining tests by unique behavioral coverage; do not delete regressions, persistence validation, or crypto isolation merely to satisfy a percentage.

## Board status interaction (architecture follow-up)

The interaction module owns pointer and keyboard moves, drop validation,
announcements, focus and a single pending reversal. Workspace commands provide
the actual committed status and an optional reversal receipt; UI feedback no
longer assumes guarded commands succeeded.

A reversal is a new tracked edit, not a transaction rollback. Recurring
completion, reversing into recurring completion, and automation in either
direction are not reversible by this UI. The receipt is valid only against the
exact committed Workspace snapshot, conservatively expiring after any later
Workspace mutation. Changing a view or dismissing feedback does not expire it.
Activity history is retained. The shared tracked-edit module prepares the
transaction before committing, so even a failed inverse cannot partially apply.

Fifteen repetitive Board test files (71 cases) are replaced by seven behavior
scenarios. The independent Board view/sort/grouping integration test remains.
The scenarios also cover persistence errors, recurrence and automation in
both directions. The browser journey exercises actual pointer drag and
recurrence persistence after reload.

## Gantt interaction (architecture follow-up)

The Gantt interaction owns schedule drafts, analysis toggles, calendar edits
and critical-task selection. Persisted workweek and excluded dates are read
directly from view preferences, rather than duplicated in local state.
Project-level Gantt analysis and rendering are mounted only in the Gantt
view, so List, Board, Table and Timeline no longer compute its projections.
The root retains shared task selection and Workspace command wiring.

The browser verification journey checks keyboard schedule application,
calendar changes, switching views and persisted dates/preferences after
reload. Existing dependency, resource and scheduling behavior is retained.

The core task view projection now consumes the exact same filtered and ordered
Tasks as the visible selection. It creates only the active view's entries and,
for Table or Timeline, its matching summary. This removes a second filter/sort
pass per Project and prevents unrelated views from constructing unused data.
