# uduzgak

Tasks, notes, documents and chats as files in folders you can share. The files are ordinary files in a folder on your computer. To share some of them, connect a server that you or someone you work with runs.

## Try it

You need Node.js 22.13 or later.

```bash
npm install
npm run dev
```

Open the address it prints and choose a demo user:

| Demo user | What they show |
| --- | --- |
| `demo-ada` | The one to start with. Shares “Robot project” and “Café opening” from one server and “Competition” from another |
| `demo-bob` | Edits the robot project and the competition, and shares “Band” and “Summer trip” |
| `demo-cem` | Has no server. Views the robot project but edits “Hardware” in it, and edits “Band”, “Café opening” and “Summer trip” |
| `demo-dia` | Is new. Edits “Summer trip”, views “Café opening”, and gets into “Competition” with its password, `robots-2027` |

The password for all four is `uduzgak-demo`. Open a second one in a private window and watch changes arrive on both sides. On your own computer, only you can use them. Their files come from [accounts/demo](accounts/demo).

A new account needs no server. The first step asks which folder on your computer to keep your files in. A name and an email address are optional, and only you can see them. The address is for a forgotten password, and for a message when someone shares a folder with you. Your account is behind your name at the bottom left.

## How it fits together

| Part | Who runs it | What it does |
| --- | --- | --- |
| App and account service | One for everyone | The pages, the accounts, and which server has which folder |
| Server | Anyone who wants to keep files | Stores the files and decides who can open them |

You only deal with folders. Each shared folder has an ID like `R4T8-K2M9`. Someone chooses “+” → “Connect to a folder” and enters it, or opens the link. The app finds the server by itself.

## One root folder

Everyone has one root folder, `/`. It holds what is on your computer and on your servers, and the folders of others that you connected to. The extension decides what a file is:

| File | Type | On disk |
| --- | --- | --- |
| `Name.list` | Task list, shown as a list, a board or a calendar | Markdown checklist |
| `Name.chat` | Chat with attachments and calls | Folder with `messages.jsonl` and the attached files |
| `Name.note` | Note | Plain text |
| `Name.md` | Document | Markdown |
| `People.people` | Who can open the folder it is in, and what it shares | JSON |
| `Name.server` | A server of yours, and the folders it shares. Only in your root folder | JSON |
| `Connected.folders` | The folders of others in your root folder | Kept by your browser, JSON when you download it |
| anything else | Upload, with a preview for images, sound, video and text | The file itself |

“My tasks” gathers your tasks from every list. It stores nothing itself.

Press “+” on a folder to add something to it. Type a name, or click elsewhere to keep the gray one.

You can change these files with any editor while the server runs.

### On your computer

Everything starts in an ordinary folder that you choose. It works without a server and without the internet, once the app has been open there before. This needs Chrome or Edge on a computer, because other browsers cannot keep files in a folder. The browser may ask for permission again after a restart.

A server gets a copy of the folders you share through it, and of nothing else. From then on everyone works on the version on the server, and your folder keeps a copy of it in the same place. The server does not learn about the folders around it. Folders of others are copied to “From <username>”. While a server is off, you can open the copies but not change them. Copying happens while the app is open.

“This computer” at the bottom left says which folder it is, and what could not be copied. If you change a copy with another program, your version stays next to it as “(changed on this computer)” and is not sent to the others.

### Task lists

```markdown
## This week

- [/] Order motors !high @demo-bob due:2027-01-08
    Ask for the 12 V version.
    - [x] Compare three motors
    - [ ] Send the order
- [ ] Test the battery

## Later

- [x] Pick a frame
```

`[ ]` is to do, `[/]` is doing and `[x]` is done. `!high` or `!low`, `@username` and `due:` belong at the end of the title, in any order, and `@` can be there for several people. Indented lines are the note, indented tasks are subtasks, and a heading with `##` starts a section. Typing the same words into “Add task” works too, and pasting several lines adds several tasks.

### Sharing

Nobody else can open anything in your root folder until you share a folder. It can be anywhere: open your `Name.server` and add it by its path, like `/Work/Robot project`, or press “People” in the folder. People you let in never see the names of the folders around it. Sharing gives it an ID and creates its `People.people`:

```json
{
  "people": { "demo-bob": "edit", "demo-cem": "view" },
  "shares": { "*": "edit", "Plan.md": "view", "Budget.note": "none" }
}
```

- `people` says what each person can do: `edit`, `view` or `none`.
- `shares` limits each item for everyone but you. `*` is the default for the rest. Nobody gets more than their own access.
- Folders inside follow the same rules. Give one its own `People.people` to make an exception for someone who can open the shared folder. Or share it by itself too, for people who cannot open the one around it. `none` keeps a person out of the whole branch.
- Only the owner can change these files. Deleting one stops the sharing it describes.
- A file with a mistake in it shares nothing.

There are three ways to let someone in, all under “People”:

- **Add their username.** The folder waits in their app until they accept it.
- **Send them a personal link.** It works for the first person who opens it, once, and for a week.
- **Set a password**, for a group. Give everyone the ID or the link, and the password.

What happens when someone connects depends on the folder:

| They are | Result |
| --- | --- |
| On the list with `edit` or `view` | It opens |
| Not on the list, with a personal link from you | They get in, and are added with the access you chose for it |
| Not on the list, and the folder has a password | They enter it once, and are added with the access you chose for it |
| Not on the list, with neither | They cannot open it until you add them |
| Set to `none` | They cannot open it, even with the password |

Someone you remove from a folder with a password is set to `none`, so they cannot come straight back. Removing them again forgets them.

#### Who is who

Everyone has a key of their own, made in their browser. Servers remember whose key it is, so nobody else can use that name there, not even whoever runs the website. The server learns the key when someone first comes in.

- With a personal link it is certain, because the link came from you.
- With a username, the website names the key. With a password, people choose their name themselves. So both show “Not confirmed”. To be sure, choose “Confirm…” and ask the person for the code on their Account page.
- “Has a new key” means that someone made their account anew, or that somebody pretends to be them. They stay out until you have asked them and accept it.

### Several servers

With more than one server, “People” in a folder has “Shared through”, which moves the folder to the server you choose. It keeps its ID, people and password, and nobody has to connect again. “Move…” does the same for other items in the root folder, and can take something off a server so only your computer has it.

### Another device

What is on your servers is there as soon as you sign in. What is only on your computer stays there. The list of folders you connected to is in your browser: download `Connected.folders`, then load it on the other device.

## Run a file server

Anyone can run one, on a rented server, a Raspberry Pi or a computer at home. Others can open what you share while it is on.

### On Windows

In the app, “New” → “Server” has a download. Open it, and choose “Connect it to my account” on the page that appears. That is all: there is no Docker, no terminal and no administrator. Windows warns about it, because the program is not signed yet.

It installs itself for you only, starts with Windows, and gets a free address from Cloudflare. That address changes at times, and the server tells the app. Cloudflare means these for trying things out and promises nothing, so for work that matters, enter your own domain on the page of the server. “uduzgak server” in the Start menu opens that page, and only this computer can. It updates itself when nobody uses it, at the latest after a day, and its page has a button for right now. It only takes what the account service has signed, and if the new version does not start, the old one comes back. To remove it, use the page or the Windows settings. Your files stay in `uduzgak-server` in your user folder.

`npm run installer` makes the program, `dist/uduzgak-server.exe`, on any system. It is Node.js with the code of [server](server) and [installer](installer) in it. The Docker setup of the website does this too. Set the build argument `UDUZGAK_APP` if your website is not `https://uduzgak.com`.

### With Docker

This needs a domain, this repository and [Docker](https://docs.docker.com/get-docker/). Everything is in [file-server](file-server), so go there first:

```bash
cd file-server
```

In the app, “New” → “Server” makes a `Name.server` file that shows these steps too.

Copy `example.env` to a file named `.env`, and fill in the copy. It explains each line. There are two ways to reach a server:

- **A tunnel**, for a computer at home. The router needs no changes, and your home address stays private. At Cloudflare, create a tunnel, copy its token to `.env`, and add a published application with your domain and the service `http://files:4180`. Cloudflare can read what passes through it, and its free plan refuses uploads above 100 MB.
- **Direct**, for a computer with its own public address. Point the domain at it, and open ports 80 and 443. [Caddy](https://caddyserver.com) gets the HTTPS certificate.

Start it, and let it show its key:

```bash
docker compose up -d --build
```

```bash
docker compose logs files
```

Write the address of your server into your `Name.server` file, paste the key, and press “Connect”. The server also shows a link that has the key in it already.

A server accepts nobody without its key, and makes a new one each time it starts. Once it is connected, the key no longer works, and only your account owns the server. To connect it to another account, stop it and delete its settings. The files stay on it, and nothing is shared until you choose folders again:

```bash
docker compose down
```

```bash
docker volume rm uduzgak-files_settings
```

Without Docker, `npm run server` does the same with Node.js alone. It takes these variables, and needs an HTTPS proxy in front to let others in:

| Variable | Meaning | Default |
| --- | --- | --- |
| `UDUZGAK_APP` | Address of the app. Only its pages may use the server | `https://uduzgak.com` |
| `UDUZGAK_ADDRESS` | Address of this server, for the link it shows | `http://localhost:<PORT>` |
| `UDUZGAK_FILES` | Where the files are | `~/uduzgak-server/files` |
| `UDUZGAK_SETTINGS` | Where its settings are | `~/uduzgak-server/settings` |
| `UDUZGAK_ICE_SERVERS` | JSON array of STUN and TURN servers for calls outside your network | None |
| `PORT` | Port to listen on | `4180` |

To update, get the newest version of the repository and run `docker compose up -d --build` again. The app says when a server is too old.

**Back it up yourself.** Copies on people's computers only have what they could open. These stop the server, write `backup/file-server.tgz` and start it again:

```bash
docker compose stop
```

```bash
docker compose run --rm backup
```

```bash
docker compose up -d
```

To move to another computer, stop the old one for good. Copy `.env` and the folder `backup` into `file-server` on the new one, and run these there. The domain and everyone's folders stay the same.

```bash
docker compose build files
```

```bash
docker compose run --rm restore
```

```bash
docker compose up -d
```

Deleted items move to `.trash` among the files, and stay there until you empty it.

## Run the website

The website is the app and the accounts. There is one for everyone, and it holds no files, except those of the demo users. [website](website) has the Docker setup, which works like the one of the file server: go there, copy `example.env` to `.env`, and create a tunnel of its own, with the service `http://website:4173`.

```bash
cd website
```

```bash
docker compose up -d --build
```

Backing up and moving work the same way too, with `docker compose build website` on the new computer. The backup has everyone's locked keys and email addresses, so keep it private.

#### Emails

Emails are optional. Without them the website asks for no addresses, and only the recovery code helps with a forgotten password. They go through [Resend](https://resend.com), which is free for up to 100 a day, because mailboxes refuse most emails that come straight from a computer at home.

1. Create an account at Resend. Under “Domains”, add your domain and choose “Sign in to Cloudflare”. That adds the DNS records for you.
2. Under “API Keys”, create a key with “Sending access” for that domain only.
3. Put it into `.env` after `RESEND_API_KEY=`. If your domain is not `uduzgak.com`, fill in the two lines below it as well.
4. Run `docker compose up -d`.

Resend sees the address and the text of what it delivers. That is never a file, or the name of a folder, because the website does not know them. Links for a new password pass through it too, so someone with access to it could take over an account on the website. They would still have a new key, which servers refuse until the owners accept it.

Both can run on one computer. They still only meet over the internet, so either can move away later.

### Without Docker

```bash
npm start
```

This builds the app and serves it with the account service on `http://localhost:4173`. It only accepts connections from the same computer. To let others in, put an HTTPS proxy in front that passes on the `Host` header and sets `X-Forwarded-For`, and set `UDUZGAK_DEMO=0`. With Caddy:

```
uduzgak.example.com {
    reverse_proxy 127.0.0.1:4173
}
```

| Variable | Meaning | Default |
| --- | --- | --- |
| `UDUZGAK_DIR` | Where everything is kept | `~/.uduzgak` |
| `HOST` | Address to listen on. Only change it when nothing but your proxy can reach the port | `127.0.0.1` |
| `UDUZGAK_PROXY` | `1` when your proxy runs on another computer or in another container | Off |
| `UDUZGAK_DEMO` | `0` turns off the demo users and “Keep files here”. `public` lets everyone use the demo users, without uploads, and puts their files back every day. The Docker setup does that for now | On |
| `PORT` | Port for `npm start` | `4173` |
| `RESEND_API_KEY` | The key for sending emails. The two below are needed with it | No emails |
| `EMAIL_FROM` | Who emails come from, like `uduzgak <hello@example.com>` | |
| `UDUZGAK_APP` | The address of the website, which links in emails lead to | |

Back up `accounts.sqlite`, which has everyone's locked keys, and `pass-key.pem`, which signs new versions of the program for Windows.

## Limits

- Whoever runs a server can open every file on it, also those that `People.people` keeps from others. Only put files on a server of someone you trust. If you run one, turn on disk encryption, such as BitLocker, so that a stolen computer does not give the files away.
- The website never gets your password, and has your key only behind a lock that the password opens. So whoever runs it cannot sign in to servers as you. Two things are left to trust: it delivers the app itself, so a dishonest one could send a changed app. And it could try to guess weak passwords.
- While the website is down, nobody can sign in on a new device. Where you are signed in, servers keep working.
- While its server is off, a folder can only be read, from the copy on your computer.
- Everyone who may open a file sees who else has it open, and where they are in it. Nothing about that is stored.
- What others do on a server shows at once, also while you type in the same text. Changes that someone makes on the disk, with another editor, take a few seconds.
- When two people changed the same place while the server was off, the second one chooses which text to keep.
- A file can be 20 MB, and a call six people.
- A forgotten password needs the recovery code from when the account was made. With a confirmed email address you can also get a link, but then your account has a new key, and people who share folders with you have to accept it. With neither, nobody can open the account again.

[CONTRIBUTING.md](CONTRIBUTING.md) explains the code.
