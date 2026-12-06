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
- Durable register cache currently stores decoded records keyed by room. A preview with the wrong key and no pending packets can reuse cached decoded data. Define and implement cache authentication/key binding before enabling remote Apply. Remote preview remains manual and read-only; no Apply or automatic sync is introduced by this change.
- Other lint exceptions are deliberate migration backlog, not suppressed findings to call a clean migration.
- Review remaining tests by unique behavioral coverage; do not delete regressions, persistence validation, or crypto isolation merely to satisfy a percentage.
