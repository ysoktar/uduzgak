# Plan: folders on anyone's server

Steps 1 to 5 below are built, and the [README](README.md) describes how to use them. So are the files on your own computer. Help with a forgotten password is still to come.

## The idea

People only deal with folders. Each shared folder has an ID. You enter the ID, and the folder appears in your root folder `/` like any other. The app finds out by itself which server has it.

Your files start in a folder on your own computer. A server gets a copy of the folders you share through it, so others can open them while your computer is off. Users run these servers themselves. We run only the accounts, and a directory that says where each folder is.

## The three parts

| Part | Who runs it | What it does |
| --- | --- | --- |
| **App** | We serve it, everyone uses it in a browser | Shows your root folder, lists, chats, notes and documents |
| **Account service** | We | Accounts, and which server has which folder |
| **Server** | Anyone who wants to host files, as a separate add-on | Stores the files and decides who can open them |

## Who stores what

### Our database

| Table | Contents |
| --- | --- |
| Users | Username, public key, the secret key behind a lock, optional name and email |
| Servers | ID, address, owner |
| Folders | ID, and which server has it |
| Invitations | Which folder ID waits for whom, until they answer |

We do not store files, folder names, folder passwords, or who has connected to what.

### A server

- The files, as ordinary folders and files
- The `.server` file of its owner
- A `People.people` file in each shared folder

### The app, for each person

- The folder on their computer: their own files, and a copy of everything they can open on servers
- `Connected.folders`: the IDs of the folders they connected to, with the last known name and owner of each. It is a file they can download and load on another device.

## What people see

Ada hosts a server. Bob does not.

```
Ada's root                     Bob's root
/                              /
  Robotics.server                Robot project/     from Ada
  Robot project/
  Competition/
  Diary.note
```

Bob sees “Robot project” because its People file lets him in. He is not told about “Competition”. “Diary.note” is not in a served folder, so only Ada can open it.

## The special files

### `.server`

It exists only in the root folder of someone who hosts, and only they can see it. It lists the folders the server serves:

```json
{
  "id": "K7F2-M9QX",
  "folders": [
    { "id": "R4T8-K2M9", "name": "Robot project", "password": "<hash>", "gives": "view" },
    { "id": "M2C6-X8PW", "name": "Competition" }
  ]
}
```

- Opening it shows the settings: the folders it serves, a field to add another by its path, their IDs and passwords, and whether the server can be reached.
- One server can serve many folders. Someone with several servers has several of these files.
- When someone has several, they choose which server each folder is shared through. The folder moves there and keeps its ID, people and password.
- It cannot be created in, moved to or uploaded to any other folder.
- Any folder can be served, wherever it is. You add it to the list by its path. `name` is that path on the server, such as `Work/Robot project`.
- Whoever connects to a folder inside others sees its name, but never the names of those around it. Its ID stands for them.
- A folder and one inside it can both be served, each with its own people. `none` in the outer one also closes the inner one.
- Renaming a folder in the app updates the list. If a folder is renamed on the disk, the settings show it as missing and ask which folder it is now.
- Serving a folder gives it an ID and tells our directory. Nobody does that by hand.

### `People.people`

It works as it does today, inside a folder:

```json
{
  "people": { "bob": "edit", "cem": "none" },
  "shares": { "Budget.note": "none" }
}
```

A folder without this file is shared with nobody, even when it is served. Members can see the file, so it never contains a password.

## Connecting to a folder

1. Ada sends Bob the ID, or a link that contains it.
2. Bob chooses **+ → Connect to a folder** and enters it.
3. Our directory says which server has the folder.
4. The app asks that server. The answer depends on the People file:

| Bob is | Result |
| --- | --- |
| Listed with `edit` or `view` | The folder opens. No password is needed. |
| Not listed, and the folder has a password | He enters it once. The server adds him to the People file with the access the owner chose. |
| Not listed, and there is no password | He cannot open it. |
| Set to `none` | He cannot open it, even with the password. |

5. The folder appears in his root, and his app remembers the ID.

Afterwards:

- Changes to the People file apply within seconds.
- Removing someone from a folder that has a password sets them to `none`. Otherwise they could come straight back.
- Changing a folder's password does not affect people who are already in.
- Taking a folder out of your root deletes nothing. You can connect again.
- The owner's name next to a folder tells two with the same name apart.

## Access

Every request passes these steps, on the server:

1. **Who are you?** The app signs a short-lived pass with your own key. It names you and the address of one server, so a dishonest server cannot use it anywhere else. The server compares the key with the one it remembers for your username.
2. **Is the folder served?** It must be in a `.server` file.
3. **What may you do?** `People.people` decides, as today. The app hides what you cannot do, but never decides it.

Also:

- A folder ID is not a secret. It opens nothing by itself.
- Folder passwords go straight from the app to the server, which keeps only a hash. Wrong guesses are slowed down.
- Usernames cannot change, because People files contain them.
- A server accepts browser requests only from the app's own address.

What this does not protect against:

- Whoever runs a server can read the files on it.
- We deliver the app, so people have to trust us with that. [More on this](#next-nobody-has-to-trust-the-website) is below.
- If the account service is down, nobody can sign in on a new device or connect to a new folder. Everything else works.
- Only the person who runs a server can back it up. The setup has to say so.

## Setting up a server

| Way | For |
| --- | --- |
| Docker Compose, the main way | Rented servers, network storage, anyone who knows Docker |
| One command with Node.js | Trying it, or no Docker |
| Installer for Windows and Mac, later | People who do not use a terminal |

1. Make a `.server` file in the root folder. It explains how to start a server.
2. Start the server. It shows a secret key, and a link with the same key in it.
3. Write the address into the file and paste the key. The app connects the server to your account. Nobody else can, because only someone at the server sees the key.
4. Add the folders to serve, and choose who can open each one.

The owner provides the address. The setup supports a domain with an automatic certificate, an existing web server in front, or a tunnel service for a home connection. It then checks that the server can be reached from outside, and says what to fix if not.

To back up, copy the files and the settings. The README has the commands.

## Accounts

- One account works for every server.
- An email is optional. It is for a [forgotten password](#when-someone-forgets-their-password), and to tell someone about a folder that was shared with them.
- Someone without a server can open folders of others, but has no place for files of their own. The app says so and offers the server add-on.

## Order of work

Each step works by itself and is checked in a real browser before the next one.

1. **Split.** Built. Separate the account service from the server, with signed passes between them. Nothing changes for people yet.
2. **`.server` and folder IDs.** Built. The settings page, the directory, and connecting to a folder by ID.
3. **Folder passwords.** Built. Joining with one, blocking and changing it.
4. **Several servers.** Built. Folders from different servers in one root, and what to show when one is offline.
5. **Easy setup.** Built: a Docker setup for the file server and another for the website, setup link, address check, update notice, backup and moving. The image is built on the server for now, and not published anywhere.
6. **Going live.** Our account service on a real server, with a recovery code and email for forgotten passwords, which are built.
7. **Local from the start.** Built. A folder on your computer, no server needed, and copies of what servers have.
8. **Later.** Changes made while a server is off, an installer, and servers that work without our account service.

## Later: the server for Windows

It installs itself, connects with one click and gets an address on its own. What is left:

- Sign the program, so Windows stops warning about it. That needs a certificate, which costs money each year.
- An address that stays, without an account at Cloudflare. The free ones are for trying things out.
- The same for Mac.
- On the computer the app is used on, share the folder the app already keeps files in, instead of a second copy of them.

Being on the same computer must not be enough to claim a server: other programs and web pages can reach `localhost` too. So its page has a secret address.

## Next: nobody has to trust the website

Steps 1 to 3 below are built, and so is a test for each attack in step 4. So is the email for a forgotten password. What is left: a key for releases, and an app to install.

Before, the website said who someone is, and servers believed it. Whoever controlled the website could therefore act as anyone. Now people prove it themselves, and the website cannot.

### What changes for people

- Signing up and signing in look the same: a username and a password.
- At sign-up you get a **recovery code** to keep. With it, a forgotten password costs you nothing.
- If you added an **email**, you can also get back in without the code. People who share folders with you then have to let you in again.
- You let someone in by sending them a **personal link**. Typing a username still works.
- Everyone has a **code**, like `4T9WX-0C7HM-QZ2RD-81KVA-E6N3P`. It is not a secret. Two people can compare it to be sure of each other.

### The idea

Everyone has a pair of keys, made in their browser. The **secret key** signs, and never leaves their devices unlocked. The **public key** checks signatures, and anyone may have it. The code above is a short form of the public key.

| | Knows today | Knows after this |
| --- | --- | --- |
| **Website** | Your password, each time you sign in. It can sign as anyone. | Your public key, and your secret key locked with your password. It can sign as nobody. |
| **Server** | Your username, on the word of the website | Your username and your public key, which it remembers |
| **Your browser** | Nothing of its own | Your secret key |

### Signing up and signing in

1. The browser makes the keys.
2. It turns the password into two values, slowly, so that guessing is expensive. One **opens the lock** and stays in the browser. The other **signs in to the website**, which keeps only a hash of it. Neither can be calculated from the other.
3. The website stores the public key and the locked secret key.
4. On a new device the browser signs in, gets the locked key and opens it with the password.
5. The browser keeps the key in a form that pages can use but not copy. Signing out deletes it.

The recovery code locks a second copy of the same key. Changing the password only changes the lock, so servers notice nothing.

### Signing in to a server

Servers check signed passes already. What is new is who signs them:

1. The browser asks the server to prove which server it is. The server signs the answer with a key of its own, together with its address.
2. The browser signs a pass: who you are, **the address of this server**, and that it ends in a few minutes.
3. The server checks it with the public key that it remembers for your username. Then `People.people` decides, as today.

The address matters. Otherwise the website could send you to a wrong server, which passes your sign-in on to the right one. A server only accepts passes with an address that its owner gave it.

Servers that you used before then also work while the website is down.

### How a server learns whose key is whose

This is the one moment when someone could slip in a wrong key. So there are three ways, and People shows which one was used:

| Way | What happens | Trust in the website |
| --- | --- | --- |
| **Personal link**, suggested first | Ada makes a link for Bob and sends it herself. It works once, for a week. Bob's browser shows it to the server together with his key. | None |
| **Folder password** | Whoever knows it gets in, and the server remembers their key. | None, if the link came from Ada |
| **Username** | Ada types `bob`. The folder then waits in his app, and the website only knows that there is an invitation, not what the folder is called. The server takes the key that the website names, and People shows “not confirmed”. | The first time. Comparing codes confirms it. |

- Links also contain the code of the **owner**, so the browser knows that it reached a server of Ada's and not of someone else. The owner signs which servers are theirs, so a folder can still move between them.
- What follows `#` in a link is not sent to the website.
- A server keeps one key for each person, for all its folders. When a folder moves to another server, the keys of its people go along.
- **A different key for a known name is refused.** The owner sees “bob has a new key” and can accept it, after asking Bob.

### When someone forgets their password

| They have | What happens |
| --- | --- |
| The **recovery code** | It opens the second copy of their key, and they choose a new password. Everything works as before. |
| Only an **email** | They get a link that works once, for an hour. They choose a new password, and their browser makes a **new key**. Owners see “bob has a new key” and accept it. On their own server, they connect again with the key that the server shows. |
| Neither | The account is lost. Files on their computer and on their server stay. |

An email cannot bring the old key back. If it could, the website could open everyone's key too, and people would have to trust it again.

- The email is optional, and has to be confirmed with a link before it can be used.
- The page says “If this account has an email, we sent a link”, whether or not there is one. Otherwise anyone could find out who has an account.
- When a password or an email changes, the old address gets a message about it.
- Requests are limited, for each account and for each connection, so nobody can flood a mailbox.

What sending emails needs:

- **A sending service.** Email sent straight from a computer at home is mostly blocked or ends up in spam. Resend fits: an ordinary web request, no extra library, and up to 100 emails a day for free.
- **A few DNS records** for `uduzgak.com` at Cloudflare. They show that the service may send for the domain.
- **Its key** in `website/.env`, next to the key of the tunnel. It is never in the repository.
- **A sender address**, such as `hello@uduzgak.com`. Cloudflare can forward replies to an ordinary mailbox for free.
- **A note for users** that the sending service sees their address when an email is sent.

A website without these settings works as well. It does not ask for an email, and says that only the recovery code helps.

### The program for Windows

It updates itself with what the website signs, so whoever controls the website could put any program on those servers. That would undo everything above.

Releases get a key of their own, which is not on the website. It stays on the computer where you make releases, with a backup somewhere safe. Installed programs accept only updates signed with it.

### What this does not solve

- **The website delivers the app.** A dishonest one could send a changed app that steals passwords when people type them. Only an app that people install, signed with the key for releases, prevents that. It is the last step, because everything else has to exist first.
- **Whoever runs a server can read its files**, and could change them or write in someone's name there. They cannot act as that person on any other server.
- **Cloudflare can read what passes through a tunnel**, as today.
- **Weak passwords.** Whoever runs the website could try passwords on the locked keys. So 12 characters stay the minimum, and the sign-up suggests a few random words.
- **Losing both the password and the recovery code** loses the key. An email gives you a new one, and owners have to accept it.
- **A stolen, unlocked device** can act as you until you get a new key and the owners accept it.

### What goes away

- The key that can sign as anyone. `pass-key.pem` is left for updates of the program for Windows, until step 5.
- Passwords on their way to the website
- The separate token with which a server reports a new address. It signs that with its own key.

### Order of work

Steps 1 to 4 come out together, because half of them protects nobody.

1. **Keys.** Sign-up, sign-in, changing the password, the recovery code, and the email for a forgotten password.
2. **Passes from the browser.** Servers remember keys and their own addresses, and have a key of their own.
3. **Personal links**, “not confirmed” and “has a new key” in People.
4. **Checks.** A test for each attack: a website that names a wrong key, sends people to a wrong server, or hands out an old lock, a link that is used twice, and a pass that is used too late or elsewhere.
5. **A key for releases**, before more people install the program for Windows.
6. **An app to install.**

With steps 1 to 4 all accounts are deleted and the demo users are made again. Files stay where they are. Servers have to be connected again, and folders shared again with new IDs.

### To decide

| Question | Suggestion |
| --- | --- |
| Can people be added by username alone? | Yes, shown as “not confirmed”. Otherwise nobody can be added before they open a link. |
| Is the recovery code required? | Everyone sees it once and confirms that they kept it. |
| Which service sends the emails? | Resend. Brevo sends more for free, 300 a day, but adds its own mark to each email. |
| How is the password made slow to guess? | The method used now (scrypt), from a small, well-checked library. What browsers have built in is easier to guess with graphics cards. |
| Which kind of key? | ECDSA with P-256. Every browser and Node.js have it built in. |

## Later: changes made while a server is off

For now copies are read-only while their server is off. This is how sending changes back should work.

The app already remembers which version of the server each copy came from. That is enough to tell who changed a file since then:

| Changed here | Changed on the server | What happens |
| --- | --- | --- |
| Yes | No | Send it |
| No | Yes | Download it, as now |
| Yes | Yes | Merge it if the type allows, otherwise keep both and ask |

- **Task lists** merge task by task. They only clash when two people changed the same task.
- **Chats** never clash. A message written offline is added at the end when it is sent, and shows as waiting until then.
- **Notes and documents** merge when the changes are in different paragraphs. Otherwise both versions stay, side by side, and you choose.
- **Other files** keep both versions.
- **Created, renamed, moved and deleted** items need a list of what was done, sent in order. A file deleted on one side and changed on the other stays.
- **The server still decides.** Someone who lost access while offline cannot send anything, and their version stays on their computer.

Order: chats and new files first, then task lists, then text, then renaming and deleting. Changes made to a copy with another program can use the same path, instead of being set aside.
