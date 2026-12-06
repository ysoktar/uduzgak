# Verification policy

Development, issues and pull requests are managed in `ysoktar/uduzgak` only.
`ROGOYATO/uduzgak` remains unchanged.

Run focused checks locally during development. For application releases or a
cross-cutting refactor, run the full check from a clean checkout of the exact
head being reviewed:

```sh
npm ci --include=dev --no-audit --no-fund
npm run lint
npm run build
npm exec -- vitest run --maxWorkers=2 --testTimeout=30000
```

The single `Verify` Actions workflow runs for ready pull requests to `main`.
It skips Markdown/docs-only changes and draft work, caches npm downloads,
cancels superseded runs, and runs only the server regression for server-only
changes. Application, dependency, tooling, or workflow changes get the full
suite. Manual dispatch runs the full suite. No scheduled or redundant push jobs.
If the workflow is ever made a mandatory branch-protection check, account for
GitHub's skipped-path status semantics before requiring it on docs-only PRs.

The 67 historical workflows were archived on 2026-10-30. They are retained in
Git history at `36aa495` under `.github/workflows-archive/`, not copied into the
active tree. Do not restore per-TDD workflows.

Record tested commit SHAs, actual results, and unverified risks in the PR.
When a change requires Windows-specific validation, run it locally as well.
