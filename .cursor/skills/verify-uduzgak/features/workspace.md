# Workspace persistence

## Sub-features

- Create a Project and Task through the normal forms.
- Change Task status and restore from local storage after reload.
- Reject a synthetic storage write, retain the edited title, retry explicitly and verify after reload.

## How to get to it (user POV)

Open uduzgak; use `Project name`, `Add project`, then `Task title for Verification project` and `Add task`.

## Driving it with Playwright

Run `python .cursor/skills/verify-uduzgak/scripts/verify.py --feature workspace`.
The fresh context starts with `No projects yet.`. Create `Verification project` and `Verification task`, select `doing` from `Status for Verification task`, reload, and confirm the Project heading and selected status. Read the persisted workspace document without mutating it and confirm the Task has `doing` status. Then simulate a write failure only for the Workspace storage key in the disposable context. Attempt a title edit, confirm the alert, retained draft and unchanged stored Workspace, restore normal writes, and retry. Verify the new title after reload. Capture before, rejected and after evidence.

## Gotchas

- A successful render before reload alone does not prove persistence.
- The task status is a select value (`doing`), not the display spelling (`Doing`).
