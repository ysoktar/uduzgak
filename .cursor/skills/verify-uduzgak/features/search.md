# Task search

## Sub-features

- Find a Task using text search.
- Clear the search and restore all Tasks without mutating Workspace data.

## How to get to it (user POV)

Create two Tasks in the same Project. Use the `Search tasks` textbox in the task toolbar, available with filters collapsed.

## Driving it with Playwright

Run `python .cursor/skills/verify-uduzgak/scripts/verify.py --feature search`.
Create `Verification task` and `Unrelated task`. Fill search with the first title; check its status control remains visible and the unrelated one is absent. Capture `search-filtered` evidence. Clear search, verify both return, and compare the persisted Workspace before and after to confirm filtering is not a data mutation.

## Gotchas

- Search can alter view preferences without altering Workspace data.
- Do not count hidden options in other controls as visible task results.
