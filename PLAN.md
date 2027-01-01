# Plan: folders on anyone's server

Steps 1 to 5 below are built, and the [README](README.md) describes how to use them. So are the files on your own computer. Password reset is still to come.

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
| Users | ID, username, hashed password, optional email |
| Servers | ID, address, owner |
| Folders | ID, and which server has it |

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

1. **Who are you?** The app gets a short-lived, signed pass from the account service. It names one user and one server. The server checks the signature, and never sees the account password. A dishonest server cannot use the pass anywhere else.
2. **Is the folder served?** It must be in a `.server` file.
3. **What may you do?** `People.people` decides, as today. The app hides what you cannot do, but never decides it.

Also:

- A folder ID is not a secret. It opens nothing by itself.
- Folder passwords go straight from the app to the server, which keeps only a hash. Wrong guesses are slowed down.
- Usernames cannot change, because People files contain them.
- A server accepts browser requests only from the app's own address.

What this does not protect against:

- Whoever runs a server can read the files on it.
- We could misuse the account service to act as someone, so people have to trust us with accounts.
- If the account service is down, nobody can sign in or connect. Open sessions work until their pass runs out.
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
- An email will be optional and only used to reset the password. That comes with going live, because it needs a mail service. Until then the sign-up says that a password cannot be reset.
- Someone without a server can open folders of others, but has no place for files of their own. The app says so and offers the server add-on.

## Order of work

Each step works by itself and is checked in a real browser before the next one.

1. **Split.** Built. Separate the account service from the server, with signed passes between them. Nothing changes for people yet.
2. **`.server` and folder IDs.** Built. The settings page, the directory, and connecting to a folder by ID.
3. **Folder passwords.** Built. Joining with one, blocking and changing it.
4. **Several servers.** Built. Folders from different servers in one root, and what to show when one is offline.
5. **Easy setup.** Built: a Docker setup for the file server and another for the website, setup link, address check, update notice, backup and moving. The image is built on the server for now, and not published anywhere.
6. **Going live.** Our account service on a real server, with password reset by email.
7. **Local from the start.** Built. A folder on your computer, no server needed, and copies of what servers have.
8. **Later.** Changes made while a server is off, an installer, and servers that work without our account service.

## Later: a server on the same computer

Someone who runs the server on the computer they use the app on should have less to do. Nothing is decided yet. Ideas:

- The app finds the server at `localhost`, so nobody types its address.
- Starting the server opens the link with the key in the browser, so there is nothing to paste.
- An installer for Windows and Mac does all of it, without Docker or a terminal.
- The server could use the folder the app already keeps files in, instead of a second copy of them.

Others still need an address to reach it, so the tunnel or domain stays a separate step for when you first share something. Being on the same computer must not be enough to claim a server: other programs and web pages can reach `localhost` too.

## Next: changes made while a server is off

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
