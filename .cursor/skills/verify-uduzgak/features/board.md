# Board status and Undo

## Sub-features

- Switch from List to Board.
- Move Task status without dragging, then undo it.

## How to get to it (user POV)

Create a Project and Task. Use `Task view` to choose `Board`; use `Move Verification task to Doing` and `Undo Board status change`.

## Driving it with Playwright

Run `python .cursor/skills/verify-uduzgak/scripts/verify.py --feature board`.
After creating the fixture through the UI, select Board, click the named move action, and check the Task's status selector equals `doing`. Capture the moved state. Click Undo and verify status returns to `todo`. Save final evidence.

## Gotchas

- This journey verifies the keyboard-accessible action; a change that specifically affects pointer drag/drop requires a focused additional journey rather than inferring coverage.
- Undo must restore the previous status, not just remove its button.
