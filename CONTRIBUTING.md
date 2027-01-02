# Contributing

```bash
npm run check
```

This runs the linter, the tests and the build. Then try it in a real browser, which needs Chrome or `CHROME_PATH`:

```bash
npm run journeys
```

## Where things are

| Path | Contents |
| --- | --- |
| `shared/` | File types, IDs, the rules for where items can be, and the task list and chat formats, used by the servers and the browser |
| `shared/keys.mjs` | Everything with someone's secret key: locking it, signing passes, and checking the greeting of a server. Runs in the browser |
| `accounts/` | The account service: public keys, locked keys, sessions, invitations, and the directory of servers and folders |
| `accounts/emails.mjs` | Confirming addresses, links for forgotten passwords, and who gets which email how often |
| `accounts/mail.mjs` | Hands an email to the service that delivers it |
| `accounts/demo/` | What the demo users start with, as real files. Raise `dataVersion` in `accounts/service.mjs` after changing them |
| `website/` | Docker setup of the app and the accounts |
| `file-server/` | Docker setup of the server add-on |
| `server/` | The server people run themselves. It never imports from `accounts/`, and needs no packages |
| `server/host.mjs` | Checks the pass of every request, and connects a new server to its owner |
| `server/passes.mjs` | Reads what people signed, and signs for the server |
| `server/keys.mjs` | Whose key is whose, as this server learned it |
| `server/served.mjs` | Which folders are shared. The only place that reads or writes the `.server` file |
| `server/people.mjs` | Who may do what. The only place that reads or writes `People.people` |
| `server/files.mjs` | Every request about files. Each one goes through `open` or `openPlace` |
| `server/disk.mjs` | The only code that touches the files |
| `src/connections.ts` | Builds the root folder from all servers, and connects, shares and moves folders |
| `src/local.ts` | Answers what a server would, from the folder on this computer |
| `src/copies.ts` | Copies what servers have into that folder. Never overwrites what someone changed there |
| `src/folder.ts` | The only code that touches that folder |
| `public/sw.js` | Keeps the app itself in the browser, so it opens without the internet |
| `src/Desk.tsx` | Loads the tree and shows the view for the open item |
| `src/items.tsx` | Create, rename, move, delete, upload and drag |
| `src/*View.tsx` | One view per file type |
| `test/journeys.mjs` | What people do, in a real browser |

## Rules

- **The files are the data.** Do not add a second place that stores or caches what a file says, beyond what can be rebuilt from it. The copies on someone's computer are for reading, and the server has the version that counts.
- **Access is decided on the server**, in `people.mjs`. The browser hides what you cannot do, but never decides it. A new request needs a test that someone with `view` and someone without access are refused.
- **Check access after reading the request body.** It can change while an upload is on its way.
- **One tree, one set of actions.** Your own folders and shared ones use the same components.
- To add a file type, start with `shared/file-kinds.mjs`. The type checker shows the rest.
- Delete before you add. Comments explain why, never what.

- **The account service never sees files, folder names, folder passwords, account passwords or secret keys.** What it says about keys and servers can be wrong, so the app and the servers check it. `server/trust.test.mjs` has a test for each way to cheat.
- A path in the app starts with the ID of a server, and a path on a server with the username of its owner. `src/api.ts` translates.
- There are no real users yet, so do not write code for old data. Raise `dataVersion` after changing a table: the accounts then start empty, with new demo users.
- Raise the version in `package.json` with every change people notice, and say what changed in [CHANGELOG.md](CHANGELOG.md).
- Raise `shared/version.mjs` when the app needs something older servers cannot do.

[PLAN.md](PLAN.md) has the decisions behind this, and what is still to come.

For reviews we use [deslop and the code quality review](https://github.com/cursor/plugins), [improve-codebase-architecture](https://github.com/mattpocock/skills), [Impeccable](https://github.com/pbakaus/impeccable) and the interface skills by [Jakub Krehel](https://github.com/jakubkrehel/skills) and [Emil Kowalski](https://github.com/emilkowalski/skills). `.claude/skills/verify` covers checking a change in the running app.
