# Changes

The version is in `package.json`, on the account page, and in what a server prints. The middle number goes up when something new arrives, the last one for fixes.

## 0.13.0

- **A forgotten password without the recovery code.** With a confirmed email address, you get a link to choose a new password. It works once, for an hour.
- That gives your account a new key, because nobody can open the old one. So people who share folders with you have to accept it, and your own server asks for its key again.
- An email tells you when someone shares a folder with you. You can turn that off on your Account page.
- Changing your email address needs your password, and the old address gets a message.
- A website only asks for an address if it can send emails.

## 0.12.0

- The main color is purple, in light and dark.
- The logo is only the `/`, without a box around it.

## 0.11.0

- **Nobody has to trust the website with who they are.** Your browser makes a key of your own. The website gets neither your password nor your key, and cannot sign in to servers as you.
- New accounts get a recovery code. It is the way back in after a forgotten password.
- Someone you add by username sees the folder in their app and adds it with one click.
- Personal links let one person in, once, for a week.
- “People” says when it is not confirmed who someone is, or when they have a new key, and has a code to compare.
- The app checks that a server belongs to whom it should before it sends anything there.
- All accounts start anew. Connect your server again with the key it shows, and share your folders again. Your files stay where they are.

## 0.10.0

- Next to the name of a list, chat, note, document or People file you see who else has it open.
- In a text you see the cursors and selections of the others, in a list the task each of them is at, and in a chat who is typing.
- Servers need this version too. The one for Windows updates itself.

## 0.9.0

- Several people can type in the same note or document at the same time, and everyone's words stay. Undo only takes back your own.
- What others do shows at once instead of after a few seconds: text, tasks, messages, files and who has access.
- It only asks which text to keep when two people changed the same place while the server was off.
- Sharing the first folder from your computer no longer shows it twice now and then.
- Servers need this version too. The one for Windows updates itself.

## 0.8.0

- “My tasks” at the top left shows what you have to do from every list, by date: tasks assigned to you, and everything in lists only you can open. Check them off, change them and add new ones there. They stay in their lists.

## 0.7.0

- The server for Windows updates itself when nobody uses it. Version 0.6.0 cannot do that yet, so download it once more.
- It only says that it is ready when its new address works.
- If a new version does not start, the server goes back to the old one.

## 0.6.0

- A server for Windows is one download: open it, and connect it to your account with one click. It needs no Docker, terminal or domain.
- It gets a free address, and tells the app when that changes. It can use your own domain too.

## 0.5.0

- A task can have subtasks. Its row counts how many are done and folds them away.
- Sections group the tasks of a list. In the file they are headings.
- Pointing at a task highlights the whole task.
- Documents show tables.
- The root folder stays in view while the file tree scrolls.
- Long titles stay inside their day in the calendar.
- The demo is larger: a robot project, a competition, a café opening, a band and a trip.

## 0.4.0

- Click the title of a task to change it. Enter goes on with a new task below it.
- Date, person and priority are set with a click, next to the title and while adding a task.
- Several people can be on one task.
- Every task shows its note, date, person and priority in the same columns.
- Pasting several lines makes several tasks.
- Everyone can try the demo users on the website. They cannot upload, and their files are put back every day.
- Opening a task shows everything about it, and changes save themselves.

## 0.3.0

- A `.server` file is a form: write the address of your server, paste the key it shows, and it is connected. The link has the same key in it.
- The steps to start a server are written for people who never did.
- A server that is connected again keeps its files.

## 0.2.0

- Choosing a folder for your files is the first step after creating an account.
- Accounts can have a name and an email address. An account page changes them and the password.
- A server connects with the `.server` file made in the app. The link it prints still works.
- All earlier accounts are deleted.

## 0.1.0

- Files start on your computer. A server shares any folder you choose, and your computer keeps copies.
