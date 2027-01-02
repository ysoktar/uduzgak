import { createHash } from 'node:crypto'
import { messagesFile } from '../shared/chat-log.mjs'
import { freeName, kindOf, peopleFile, portableUploadName, validName } from '../shared/file-kinds.mjs'
import { newId, newKey, readId, readKey, validUsername } from '../shared/ids.mjs'
import { serverVersion } from '../shared/version.mjs'
import { changeList, checkPlace, insideChat, reject } from '../shared/rules.mjs'
import { readList } from '../shared/task-list.mjs'
import { createChanges } from './changes.mjs'
import { createChats } from './chats.mjs'
import { openDisk } from './disk.mjs'
import { readBody, readJson, sendJson } from './http.mjs'
import { isKnownKey } from './keys.mjs'
import { createMeetings } from './meet.mjs'
import { parseKey } from './passes.mjs'
import { createPresence } from './presence.mjs'
import { createLimiter, matchesPassword, sealPassword } from './passwords.mjs'
import { allows, createPeople, everythingElse, isLevel, serializeRules } from './people.mjs'
import { isServerFile, openServed, placeOf } from './served.mjs'

const MiB = 1024 * 1024
const maxFile = 20 * MiB
const maxText = MiB
const maxRaw = 200 * MiB
const minFree = 500 * MiB
const maxUndo = 1000
/** These can change what someone may open, so everyone looks again. */
const accessActions = new Set(['people', 'join', 'share', 'password', 'link', 'handover', 'restore'])
const linkLifetime = 7 * 24 * 60 * 60_000
const maxLinks = 50

function revisionOf(data) {
  return createHash('sha256').update(data).digest('hex').slice(0, 32)
}

/** The server keeps only this of a personal link. Nobody can guess one, so it needs no slow hash. */
function linkHash(secret) {
  return createHash('sha256').update(readKey(secret)).digest('hex')
}

function isLink(link) {
  return readId(link?.id) === link?.id && /^[0-9a-f]{64}$/.test(link.hash) && ['view', 'edit'].includes(link.gives) && Number.isSafeInteger(link.until)
}

/** Personal links that still work. */
function linksOf(entry) {
  return entry?.links?.filter(({ until }) => until > Date.now()) ?? []
}

function parsePath(text) {
  const path = typeof text === 'string' && text ? text.split('/') : []
  return path.length && path.every(validName) ? path : reject(400, 'That is not a valid path.')
}

function checkOwner(path, user) {
  if (path[0] !== user) {reject(403, 'Only ' + path[0] + ' can change who has access.')}
}

function checkFolder(path) {
  if (path.length < 2) {reject(400, 'The root folder itself cannot be shared. Choose a folder in it.')}
}

/**
 * Everything the owner keeps, as ordinary files in one directory.
 * Paths in requests start with the username of the owner.
 */
export function openFiles(root, { owner, id }, keys) {
  const disk = openDisk(root, owner)
  const served = openServed(disk, owner, id)
  const people = createPeople(disk, served, owner)
  const limitPerson = createLimiter(10)
  const limitFolder = createLimiter(60)
  const chats = createChats(disk)
  const meetings = createMeetings()
  const changes = createChanges()
  const presence = createPresence((file, user) => changes.note({ action: 'here', file, user }))
  const undo = new Map()

  function tree(folder, user) {
    const owns = folder[0] === user
    const shares = owns ? people.rulesOf(folder)?.shares : undefined
    return disk.entries(folder).flatMap(({ name, kind }) => {
      const path = [...folder, name]
      const access = people.access(path, user)
      if (access === 'none') {return []}
      const { size, modified } = disk.stat(kind === 'chat' ? [...path, messagesFile] : path)
      const node = { name, kind, access, modified, limit: shares?.get(name) }
      if (owns && served.offers(placeOf(path))) {node.id = served.entryOf(placeOf(path)).id}
      if (kind !== 'folder') {return [{ ...node, size: kind === 'chat' ? undefined : size }]}
      const rules = owns ? people.rulesOf(path) : undefined
      const sharedWith = rules?.people ? [...rules.people].filter(([, level]) => level !== 'none').length : undefined
      return [{ ...node, sharedWith, children: tree(path, user) }]
    })
  }

  /** Others use the ID of a folder that is inside folders of yours. */
  function resolve(text, user) {
    const path = parsePath(text)
    const entry = path[0] === owner && user !== owner ? served.find(path[1]) : undefined
    return entry ? [owner, ...entry.name.split('/'), ...path.slice(2)] : path
  }

  /** Every operation starts here: resolve the path, then prove the caller may use it. */
  function open(path, user, { level = 'view', kinds }) {
    const kind = disk.kind(path)
    const granted = people.access(path, user)
    if (!kind || granted === 'none' || (kinds && !kinds.includes(kind))) {
      reject(404, 'This is no longer here, or it is not shared with you.')
    }
    if (!allows(granted, level)) {reject(403, 'You can view this, but not change it.')}
    return kind
  }

  function openPlace(path, user) {
    open(path.slice(0, -1), user, { kinds: ['folder'] })
    if (people.access(path, user) !== 'edit') {reject(403, 'You cannot add anything to this folder.')}
    if (path.at(-1) === peopleFile) {checkOwner(path, user)}
  }

  // Moving or deleting a folder must not touch items its owner has hidden from this person.
  function checkBranch(path, user) {
    if (path[0] === user) {return}
    if (people.access(path, user) !== 'edit') {reject(403, 'This folder contains items you cannot change.')}
    if (disk.kind(path) !== 'folder') {return}
    for (const { name } of disk.entries(path)) {
      if (name === peopleFile) {reject(403, 'Only ' + path[0] + ' can move or delete a folder with its own People file.')}
      checkBranch([...path, name], user)
    }
  }

  function checkSpace(size) {
    if (disk.free() - size < minFree) {reject(413, 'The disk of this server is almost full. Its owner needs to make room.')}
  }

  function put(folder, name, bytes) {
    const free = freeName(name, taken => disk.exists([...folder, taken]))
    disk.create([...folder, free], bytes)
    return free
  }

  async function receive(req, folder) {
    if (req.headers['content-type'] !== 'application/octet-stream') {reject(415, 'Expected a file.')}
    let name = ''
    try {name = decodeURIComponent(req.headers['x-filename'] ?? '')} catch { /* Falls back to Untitled. */ }
    const bytes = await readBody(req, maxFile)
    checkSpace(bytes.length)
    return { name: portableUploadName(name), bytes }
  }

  function make(path, { folder, content = '' }) {
    const kind = kindOf(path.at(-1))
    if (folder) {disk.makeFolder(path)}
    else if (kind === 'chat') {chats.create(path)}
    else if (kind === 'file' || kind === 'folders') {reject(400, 'Choose what to create.')}
    else {disk.create(path, kind === 'people' ? serializeRules({}) : content)}
    if (kind === 'people') {people.invalidate()}
  }

  function readText(path) {
    if (disk.stat(path).size > maxText) {reject(413, 'This file is too large to edit here. Download it instead.')}
    const data = disk.read(path)
    return { content: data.toString(), revision: revisionOf(data) }
  }

  /** What a folder looks like to someone who knows its ID. Only a name that comes with its key gets in. */
  function connect(folder, user, standing = 'known') {
    const entry = served.find(folder)
    const path = entry && [owner, ...entry.name.split('/')]
    if (!entry || disk.kind(path) !== 'folder') {return { id: folder, state: 'missing' }}
    if (standing === 'other') {return { id: folder, state: 'key' }}
    const access = standing === 'known' ? people.access(path, user) : 'none'
    if (access !== 'none') {
      // The names of the folders around it are nobody else's business, so its ID stands for them.
      const place = path.length === 2 ? entry.name : folder
      return { id: folder, state: 'open', place, node: { id: folder, name: path.at(-1), kind: 'folder', access, modified: disk.stat(path).modified, children: tree(path, user) } }
    }
    const blocked = people.rulesOf(path)?.people?.get(user) === 'none'
    return { id: folder, state: entry.password && !blocked ? 'password' : 'closed' }
  }

  /** Every file of an item, with its place inside it, and the folders that have none. */
  function contents(path, inside = []) {
    const kind = disk.kind([...path, ...inside])
    if (kind !== 'folder' && kind !== 'chat') {return [{ path: inside }]}
    const entries = disk.entries([...path, ...inside])
    return entries.length ? entries.flatMap(({ name }) => contents(path, [...inside, name])) : [{ path: inside, folder: true }]
  }

  function describePeople(path, user) {
    const entry = served.entryOf(placeOf(path))
    const links = linksOf(entry).map(({ id: link, gives, until }) => ({ id: link, gives, until }))
    const invite = entry && served.offers(placeOf(path)) ? { id: entry.id, password: Boolean(entry.password), gives: entry.gives ?? 'view', links: user === owner ? links : [] } : undefined
    const described = people.describe(path, user)
    return { ...described, invite, members: user === owner ? described.members.map(member => ({ ...member, ...keys.get(member.username) })) : described.members }
  }

  /** "sure" means that the owner asked the person. Otherwise it is only what the website says, which never replaces the key of someone who is in. */
  function learn(person, { key, sure }) {
    if (!parseKey(key)) {reject(400, 'That is not a key.')}
    if (sure === true) {
      keys.set(person, { key, via: 'code' })
      return
    }
    const known = keys.get(person)
    if (known?.key === key) {return}
    if (known && people.levelsOf(person).some(level => level !== 'none')) {reject(409, 'This server knows ' + person + ' by another key.')}
    keys.set(person, { key, via: 'name' })
  }

  // Reading a body takes time, so each action checks access again right before it writes.
  const actions = {
    async create({ req, path, user }) {
      const { folder, content } = await readJson(req, 2 * maxText)
      if (isServerFile(path)) {reject(400, 'Set up a server to get this file.')}
      if (content !== undefined && (typeof content !== 'string' || content.length > maxText)) {reject(400, 'That text is too long.')}
      checkPlace(path, folder ? 'folder' : undefined)
      openPlace(path, user)
      checkSpace(content?.length ?? 0)
      make(path, { folder, content })
      return {}
    },
    async move({ req, path, user }) {
      const to = resolve((await readJson(req)).to, user)
      const kind = open(path, user, { level: 'edit' })
      if (path.at(-1) === peopleFile) {reject(400, 'The People file stays with its folder.')}
      if (path.length < 2 || insideChat(path)) {reject(400, 'This cannot be moved.')}
      if (to[0] !== path[0]) {reject(400, 'Items stay on their server. Download it to keep a copy.')}
      if (isServerFile(path) && to.length !== 2) {reject(400, 'The server file stays in the root folder.')}
      checkPlace(to, kind)
      openPlace(to, user)
      if (kind !== 'folder' && kindOf(to.at(-1)) !== kind) {reject(400, 'The file type cannot change.')}
      if (to.length > path.length && path.every((name, index) => name === to[index])) {reject(400, 'A folder cannot go inside itself.')}
      checkBranch(path, user)
      disk.move(path, to)
      changes.note({ action: 'move', path: to })
      people.invalidate()
      served.renamed(placeOf(path), placeOf(to))
      people.moveShare(path, to)
      return {}
    },
    async delete({ req, path, user }) {
      await readJson(req)
      open(path, user, { level: 'edit' })
      if (path.length < 2 || insideChat(path) || isServerFile(path)) {reject(400, 'This cannot be deleted.')}
      if (path.at(-1) === peopleFile) {checkOwner(path, user)}
      checkBranch(path, user)
      const place = disk.trash(path)
      let shared
      if (path.at(-1) === peopleFile) {
        const folder = placeOf(path.slice(0, -1))
        shared = served.offers(folder) ? [served.entryOf(folder)] : []
        served.withdraw(folder)
      } else {shared = served.remove(placeOf(path))}
      people.invalidate()
      const id = place.at(-1).split('-').slice(1, 6).join('-')
      undo.set(id, { place, path, user, shared, limit: people.moveShare(path) })
      if (undo.size > maxUndo) {undo.delete(undo.keys().next().value)}
      return { undo: id }
    },
    async restore({ req, path, user }) {
      const { id } = await readJson(req)
      const entry = undo.get(id)
      if (entry?.user !== user || entry.path.join('/') !== path.join('/')) {reject(404, 'This can no longer be undone here. It is still in the server’s trash.')}
      openPlace(path, user)
      disk.move(entry.place, path)
      undo.delete(id)
      people.invalidate()
      served.restore(entry.shared)
      if (entry.limit) {people.restoreShare(path, entry.limit)}
      return {}
    },
    async text({ req, path, user }) {
      const { content, revision } = await readJson(req, 2 * maxText)
      if (typeof content !== 'string' || Buffer.byteLength(content) > maxText) {reject(413, 'A text file can hold up to 1 MB.')}
      open(path, user, { level: 'edit', kinds: ['note', 'doc'] })
      const current = readText(path)
      // Someone else was faster. The app puts both changes together and tries again.
      if (current.revision !== revision) {return current}
      disk.write(path, content)
      return { revision: revisionOf(Buffer.from(content)) }
    },
    async list({ req, path, user }) {
      const edit = await readJson(req)
      open(path, user, { level: 'edit', kinds: ['list'] })
      const { text, answer } = changeList(disk.read(path).toString(), edit)
      if (text.length > maxText) {reject(413, 'This list is full. Start another one.')}
      disk.write(path, text)
      return answer
    },
    async chat({ req, path, user }) {
      open(path, user, { level: 'edit', kinds: ['chat'] })
      if (req.headers['content-type'] === 'application/octet-stream') {
        const { name, bytes } = await receive(req, path)
        open(path, user, { level: 'edit', kinds: ['chat'] })
        return chats.post(path, user, { filename: put(path, name, bytes), size: bytes.length })
      }
      const { message } = await readJson(req)
      if (typeof message !== 'string' || !message.trim() || message.length > 4000) {reject(400, 'A message can hold up to 4,000 characters.')}
      open(path, user, { level: 'edit', kinds: ['chat'] })
      return chats.post(path, user, { message: message.trim() })
    },
    async meet({ req, path, user }) {
      const input = await readJson(req)
      open(path, user, { level: 'edit', kinds: ['chat'] })
      const answer = meetings.exchange(path.join('/'), input.action === 'join' ? { ...input, author: user } : input)
      if (input.action !== 'sync') {changes.note({ action: 'chat', path })}
      return answer
    },
    /** Where someone is in a file. Reading it is enough to be seen. */
    async here({ req, path, user }) {
      const input = await readJson(req, 4096)
      open(path, user, { kinds: ['note', 'doc', 'list', 'chat', 'people'] })
      presence.set(path.join('/'), user, input)
      return {}
    },
    async file({ req, path, user }) {
      open(path, user, { level: 'edit', kinds: ['folder'] })
      const { name, bytes } = await receive(req, path)
      openPlace([...path, name], user)
      return { name: put(path, name, bytes) }
    },
    /** Gives a folder an ID, or takes it back. The account service makes the IDs. */
    async share({ req, path, user }) {
      const input = await readJson(req)
      checkOwner(path, user)
      checkFolder(path)
      if (input.off === true) {
        if (disk.kind(path)) {served.withdraw(placeOf(path))}
        else {served.remove(placeOf(path))}
        return {}
      }
      open(path, user, { kinds: ['folder'] })
      const folder = input.id ?? served.entryOf(placeOf(path))?.id
      if (!folder) {return { needsId: true }}
      if (readId(folder) !== folder) {reject(400, 'That is not a folder ID.')}
      if (input.password !== undefined && !/^[\w-]{22}\.[\w-]{86}$/.test(input.password)) {reject(400, 'That is not a password line.')}
      if (!disk.exists([...path, peopleFile])) {make([...path, peopleFile], {})}
      served.offer(placeOf(path), folder, input.password ? { password: input.password, gives: input.gives === 'edit' ? 'edit' : 'view' } : {})
      // Both come from another server of the same owner.
      if (Array.isArray(input.links) && input.links.every(isLink)) {served.change(placeOf(path), { links: input.links.slice(0, maxLinks) })}
      for (const [name, entry] of Object.entries(input.keys ?? {})) {
        if (validUsername(name) && name !== owner && isKnownKey(entry) && !keys.get(name)) {keys.set(name, entry)}
      }
      return {}
    },
    /** The settings of a shared folder, for the server it moves to. Nobody else can open it from now on. */
    async handover({ req, path, user }) {
      await readJson(req)
      checkOwner(path, user)
      checkFolder(path)
      const { id: folder, password, gives, links, off } = served.entryOf(placeOf(path)) ?? {}
      if (!folder || off) {return {}}
      served.withdraw(placeOf(path))
      const known = [...people.namesIn(path)].flatMap(name => keys.get(name) ? [[name, keys.get(name)]] : [])
      return { id: folder, password, gives, links, keys: Object.fromEntries(known) }
    },
    /** Writes one file of an item that moves here from another server of the same owner, exactly as it was. */
    async raw({ req, path, user }) {
      if (req.headers['content-type'] !== 'application/octet-stream') {reject(415, 'Expected a file.')}
      checkOwner(path, user)
      if (path.length < 2) {reject(400, 'Choose a name.')}
      const bytes = await readBody(req, maxRaw)
      checkSpace(bytes.length)
      disk.ensureFolder(path.slice(0, -1))
      disk.create(path, bytes)
      people.invalidate()
      return {}
    },
    async password({ req, path, user }) {
      const { password, gives } = await readJson(req)
      checkOwner(path, user)
      checkFolder(path)
      if (!served.offers(placeOf(path))) {reject(409, 'Share this folder first.')}
      if (password !== null && (typeof password !== 'string' || password.length < 8 || password.length > 256)) {
        reject(400, 'A folder password needs at least 8 characters.')
      }
      if (password && !['view', 'edit'].includes(gives)) {reject(400, 'Choose what the password gives.')}
      const sealed = password ? await sealPassword(password) : undefined
      served.change(placeOf(path), { password: sealed, gives: password ? gives : undefined })
      return describePeople(path, user)
    },
    /** Makes a link that lets one person in, or takes one back. Only its maker ever sees it. */
    async link({ req, path, user }) {
      const { gives, cancel } = await readJson(req)
      checkOwner(path, user)
      checkFolder(path)
      const name = placeOf(path)
      if (!served.offers(name)) {reject(409, 'Share this folder first.')}
      const links = linksOf(served.entryOf(name))
      if (cancel !== undefined) {
        served.change(name, { links: links.filter(({ id: link }) => link !== cancel) })
        return { people: describePeople(path, user) }
      }
      if (!['view', 'edit'].includes(gives)) {reject(400, 'Choose what the link gives.')}
      if (links.length >= maxLinks) {reject(409, 'There are ' + maxLinks + ' links that nobody used yet. Cancel some first.')}
      const once = newKey()
      served.change(name, { links: [...links, { id: newId(), hash: linkHash(once), gives, until: Date.now() + linkLifetime }] })
      return { once, people: describePeople(path, user) }
    },
    async people({ req, path, user }) {
      const input = await readJson(req)
      open(path, user, { kinds: ['folder'] })
      if (input.leave) {
        people.leave(path, user)
        return {}
      }
      checkOwner(path, user)
      if (input.access !== null && !isLevel(input.access) && !(input.access === undefined && input.key !== undefined)) {reject(400, 'Choose what they can do.')}
      if (input.person !== undefined) {
        // Removing takes any name typed into the file by hand.
        const { person } = input
        if (typeof person !== 'string' || (input.access !== null && !validUsername(person))) {reject(400, 'That is not a username.')}
        if (person === user) {reject(400, 'This is your folder. You always have access.')}
        if (input.key !== undefined) {learn(person, input)}
        if (input.access === undefined) {return describePeople(path, user)}
        if (input.access !== null && input.access !== 'none' && !keys.get(person)) {reject(400, 'This server does not know the key of ' + person + ' yet.')}
        // Someone who knows the password could come straight back, so they are blocked first.
        const returns = input.access === null && served.entryOf(placeOf(path))?.password &&
          people.rulesOf(path)?.people?.get(person) !== 'none'
        people.setPerson(path, person, returns ? 'none' : input.access)
      } else {people.setShare(path, input.item ?? everythingElse, input.access)}
      return describePeople(path, user)
    },
  }

  /** What a page that shows "shown" has to read again. It never learns of changes in places that are closed to the person. */
  function matters({ action, path, file, user: by }, shown, user) {
    if (action === 'here') {return by !== user && file === shown.join('/') ? 'here' : undefined}
    if (accessActions.has(action)) {return 'tree'}
    if (action === 'text' || action === 'chat') {
      return path.join('/') === shown.join('/') && people.access(path, user) !== 'none' ? 'file' : undefined
    }
    return people.access(path.slice(0, -1), user) === 'none' ? undefined : 'tree'
  }

  const views = {
    async changes({ res, path, user, query }) {
      const answer = await changes.wait(res, query.has('since') ? Number(query.get('since')) : undefined, change => matters(change, path, user))
      if (res.destroyed) {return}
      // Someone who lost access a moment ago neither sees the others nor is seen.
      const here = people.access(path, user) === 'none' ? [] : presence.list(path.join('/')).filter(({ name: other }) => other !== user && people.access(path, other) !== 'none')
      return { ...answer, here }
    },
    text: ({ path, user }) => {
      open(path, user, { kinds: ['note', 'doc'] })
      return readText(path)
    },
    list: ({ path, user }) => {
      open(path, user, { kinds: ['list'] })
      return readList(disk.read(path).toString())
    },
    chat: ({ path, user, query }) => {
      open(path, user, { kinds: ['chat'] })
      const before = Number(query.get('before') ?? Number.MAX_SAFE_INTEGER)
      if (!Number.isSafeInteger(before)) {reject(400, 'That is not a message number.')}
      return { ...chats.page(path, before), meeting: meetings.count(path.join('/')) }
    },
    people: ({ path, user }) => {
      open(path, user, { kinds: ['folder'] })
      return describePeople(path, user)
    },
    contents: ({ path, user }) => {
      checkOwner(path, user)
      open(path, user, {})
      return { files: contents(path) }
    },
    raw({ res, path, user }) {
      checkOwner(path, user)
      if (disk.kind(path) === 'folder' || !disk.kind(path)) {reject(404, 'This is no longer here.')}
      res.setHeader('Content-Disposition', 'attachment')
      res.setHeader('Content-Type', 'application/octet-stream')
      res.end(disk.read(path))
    },
    server: ({ path, user }) => {
      checkOwner(path, user)
      return served.describe()
    },
    file({ res, path, user }) {
      const kind = open(path, user, {})
      if (['folder', 'chat', 'people', 'server'].includes(kind) || path.at(-1) === messagesFile) {reject(404, 'This is not a file.')}
      // Uploads are untrusted, so the browser must never run one as a page.
      res.setHeader('Content-Disposition', 'attachment')
      res.setHeader('Content-Type', 'application/octet-stream')
      res.end(disk.read(path))
    },
  }

  /** Someone who is on the list, but whose key is missing, could be anyone. */
  function checkNew(user, standing) {
    if (standing === 'other') {reject(403, 'This server knows you by another key. Ask ' + owner + ' to accept your new one.')}
    if (standing === 'new' && people.levelsOf(user).length) {reject(403, 'This server does not have your key yet. Ask ' + owner + ' to open the People file of the folder.')}
  }

  /** Lets in who has a personal link or the password of a folder, and remembers their key. */
  async function join(req, { user, key, standing }) {
    const { folder, password, once } = await readJson(req, 4096)
    if (user === owner && standing === 'known') {return}
    if (once !== undefined) {
      enterByLink({ user, key, standing, folder, once })
      return
    }
    if (typeof password !== 'string' || password.length > 256) {reject(403, 'That is not the password.')}
    const { state } = connect(folder, user, standing)
    if (state === 'open') {return}
    checkNew(user, standing)
    if (state !== 'password') {reject(403, 'Ask the owner to add you to this folder.')}
    limitPerson(key)
    limitFolder(folder)
    if (!await matchesPassword(password, served.find(folder).password)) {reject(403, 'That is not the password.')}
    // The owner may have closed it, or blocked this person, while the password was checked.
    if (connect(folder, user, standing).state !== 'password') {reject(403, 'Ask the owner to add you to this folder.')}
    const { name, gives } = served.find(folder)
    const known = keys.get(user)
    // Two people may have chosen the same name at the same moment.
    if (known && known.key !== key) {reject(403, 'Somebody else uses your name here. Ask the owner.')}
    if (!known) {keys.set(user, { key, via: 'password' })}
    people.setPerson([owner, ...name.split('/')], user, gives ?? 'view')
  }

  /** It came from the owner, so it also proves that the key and the name belong together. */
  function enterByLink({ user, key, standing, folder, once }) {
    limitFolder(folder + ' links')
    checkNew(user, standing)
    const entry = served.find(folder)
    const path = entry && [owner, ...entry.name.split('/')]
    const link = typeof once === 'string' ? linksOf(entry).find(({ hash }) => hash === linkHash(once)) : undefined
    const access = path && standing === 'known' ? people.access(path, user) : 'none'
    if (!link) {
      if (access !== 'none') {return}
      reject(403, 'This link was used already, or it is too old. Ask for a new one.')
    }
    if (people.rulesOf(path)?.people?.get(user) === 'none') {reject(403, 'Ask the owner to add you to this folder.')}
    served.change(entry.name, { links: linksOf(entry).filter(other => other !== link) })
    keys.set(user, { key, via: 'link' })
    if (!allows(access, link.gives)) {people.setPerson(path, user, link.gives)}
  }

  return {
    disk, served,
    close() {
      meetings.close()
      changes.close()
      presence.close()
    },
    async handle(req, res, { name, query, user, key, standing }) {
      const get = req.method === 'GET'
      if (name === 'tree' && get) {
        if (user !== owner || standing !== 'known') {reject(403, 'Only ' + owner + ' can open this.')}
        return sendJson(res, { version: serverVersion, children: tree([owner], user) })
      }
      if (name === 'connect' && get) {
        return sendJson(res, { owner, folders: (query.get('folders') ?? '').split(',').slice(0, 200).map(folder => connect(folder, user, standing)) })
      }
      if (name === 'join' && !get) {
        await join(req, { user, key, standing })
        changes.note({ action: 'join' })
        return sendJson(res, {})
      }
      // Anyone can write any name on a pass, so a name without its key counts for nothing.
      if (standing !== 'known') {reject(standing === 'other' ? 403 : 404, standing === 'other' ? 'This server knows you by another key.' : 'This is no longer here, or it is not shared with you.')}
      const operations = get ? views : actions
      if (!Object.hasOwn(operations, name)) {reject(404, 'Unknown request.')}
      const path = resolve(query.get('path'), user)
      const result = await operations[name]({ req, res, query, user, path })
      // A text that was not saved comes back with the newer one.
      if (!get && !['meet', 'here'].includes(name) && result.content === undefined) {changes.note({ action: name, path })}
      if (result) {sendJson(res, result)}
    },
  }
}
