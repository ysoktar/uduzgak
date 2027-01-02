import { readId, readInvite } from '../shared/ids.mjs'
import { ApiError, isUnreachable, change, changeAccount, claimServer, copyFile, greet, myCode, ownerCodeOf, problemOf, read, readAccount, saveFile, serverOf, setServer, setSilent } from './api'
import type { Access, FolderPlace, Node, People, Place, Problem } from './api'
import { adopt, copiesFrom, copiesLock, describeFolder, findFolder, knownCopies, localPlace, release, usesFolder } from './local'
import { copyNow, keepCopies } from './copies'
import type { LocalFolder } from './local'
import { arrange, flatten, isLocal } from './workspace'

/** The app keeps this file, not a server. It lists the folders of others that you connected to. */
export const foldersFile = 'Connected.folders'

/**
 * The last known name and owner say which folder it is while its server is off.
 * "key" is the code of the owner, so no other server can take the place of theirs.
 */
export interface Connected { id: string; name?: string; owner?: string; key?: string }

function key(me: string) {return 'uduzgak.folders.' + me}

function textOf(value: unknown) {return typeof value === 'string' ? value : undefined}

export function parseConnected(text: string): Array<Connected> {
  let data: unknown
  try {data = JSON.parse(text)} catch {throw new ApiError(400, 'That is not a list of folders.')}
  const { folders } = (data ?? {}) as { folders?: unknown }
  if (!Array.isArray(folders)) {throw new ApiError(400, 'That is not a list of folders.')}
  return folders.flatMap((entry: { id?: unknown; name?: unknown; owner?: unknown; key?: unknown } | null) => {
    const id = readId(entry?.id)
    return id ? [{ id, name: textOf(entry?.name), owner: textOf(entry?.owner), key: textOf(entry?.key) }] : []
  })
}

function readConnected(me: string): Array<Connected> {
  const stored = localStorage.getItem(key(me))
  try {return stored ? parseConnected(stored) : []}
  catch {return []}
}

function serialize(folders: Array<Connected>) {
  return JSON.stringify({ folders }, null, 2) + '\n'
}

function writeConnected(me: string, folders: Array<Connected>) {
  localStorage.setItem(key(me), serialize(folders))
}

/** Replaces the whole list. */
export function setConnected(me: string, folders: Array<Connected>) {
  writeConnected(me, folders)
  forgetPlaces()
}

export function connect(me: string, added: Array<Connected>) {
  const folders = readConnected(me)
  const fresh = added.filter(({ id }) => !folders.some(entry => entry.id === id))
  writeConnected(me, [...folders, ...fresh])
  forgetPlaces()
  return fresh.length
}

/** Returns what "connect" needs to undo it. */
export function disconnect(me: string, id: string) {
  const folders = readConnected(me)
  writeConnected(me, folders.filter(entry => entry.id !== id))
  return folders.filter(entry => entry.id === id)
}

/** From now on the folder belongs to whoever owns its server now, because you asked its owner about their new key. */
export function acceptOwner(me: string, id: string, server: string) {
  writeConnected(me, readConnected(me).map(entry => entry.id === id ? { ...entry, key: ownerCodeOf(server) } : entry))
  wake(server)
}

export function saveConnected(me: string) {
  saveFile(foldersFile, new Blob([serialize(readConnected(me))], { type: 'application/json' }))
}

type Places = Awaited<ReturnType<typeof ask>>
let places: { asked: string; until: number; answer: Places } | undefined
function ask(query: string) {return readAccount('places', { folders: query })}

/** Asks again the next time. Otherwise a refresh only asks every few seconds, which is soon enough for a new invitation. */
export function forgetPlaces() {
  if (places) {places.until = 0}
}

async function findPlaces(me: string, ids: Array<string>) {
  const query = ids.join(',')
  const asked = me + ' ' + query
  if (places?.asked === asked && places.until > Date.now()) {return places.answer}
  try {
    const answer = await ask(query)
    places = { asked, until: Date.now() + 8000, answer }
    localStorage.setItem('uduzgak.places.' + me, JSON.stringify(answer))
    return answer
  } catch (error) {
    // The servers work without the account service.
    if (!isUnreachable(error)) {throw error}
    if (places?.asked === asked) {return places.answer}
    const stored = localStorage.getItem('uduzgak.places.' + me)
    if (!stored) {throw error}
    // eslint-disable-next-line typescript/no-unsafe-type-assertion -- only the line above writes it
    return JSON.parse(stored) as Places
  }
}

/** A server that did not answer gets a pause, so the others stay fast. */
const resting = new Map<string, { until: number; problem: Problem }>()
export function wake(server: string) {
  resting.delete(server)
  forgetPlaces()
}

async function answerFrom<Answer>(server: string, load: () => Promise<Answer>): Promise<{ answer?: Answer; problem: Problem }> {
  const rest = resting.get(server)
  if (rest && rest.until > Date.now()) {return rest}
  try {
    const answer = await load()
    resting.delete(server)
    setSilent(server, false)
    return { answer, problem: 'offline' }
  } catch (error) {
    if (!(error instanceof ApiError)) {throw error}
    // Whatever is wrong with one server, the rest of the root folder still opens.
    const problem = problemOf(error)
    resting.set(server, { until: Date.now() + 10_000, problem })
    setSilent(server, true)
    forgetPlaces()
    return { problem }
  }
}

const patience = 6000

/** What servers and folders held when they last answered. An open note with unsaved text must survive a server that drops out. */
const latest = new Map<string, Array<Node>>()

async function loadServer({ id }: Place, me: string): Promise<Array<Node>> {
  const names = 'uduzgak.server.' + id
  const { answer, problem } = await answerFrom(id, () => read('tree', id, '', patience))
  if (!answer) {
    const name = localStorage.getItem(names) ?? id + '.server'
    const copies = copiesFrom(id)
    const items = copies.length ? copies : latest.get(me + ' ' + id)?.filter(node => node.kind !== 'server') ?? []
    return [...items, { name, path: id + '/' + name, kind: 'server', access: 'view', modified: 0, problem: problem === 'stranger' ? 'key' : problem }]
  }
  const file = answer.children.find(node => node.kind === 'server')
  if (file) {localStorage.setItem(names, file.name)}
  const nodes = arrange(answer.children, id)
  latest.set(me + ' ' + id, nodes)
  return nodes
}

async function loadConnected(server: string, folders: Array<Connected>, me: string): Promise<Array<Node>> {
  const { answer, problem } = await answerFrom(server, () => read('connect', server, 'folders=' + folders.map(({ id }) => id).join(','), patience))
  const owner = answer?.owner ?? folders.find(entry => entry.owner)?.owner
  const code = ownerCodeOf(server)
  return folders.map(entry => {
    if (problem === 'stranger' || (answer && entry.key && entry.key !== code)) {return closedNode(entry, server, 'stranger')}
    const found = answer?.folders.find(({ id }) => id === entry.id)
    // It may have moved to another server.
    if (found?.state === 'missing') {forgetPlaces()}
    if (found?.node && owner) {
      entry.name = found.node.name
      entry.owner = owner
      // From now on only this owner counts.
      entry.key = code
      const nodes = arrange([{ ...found.node, path: server + '/' + (found.place ?? found.node.name) }], server)
      latest.set(me + ' ' + entry.id, nodes)
      return nodes[0]
    }
    const copy = found ? undefined : copiesFrom(server).find(node => node.id === entry.id)
    if (copy) {return copy}
    const before = found ? undefined : latest.get(me + ' ' + entry.id)
    if (before) {return { ...before[0], problem: 'offline' as const }}
    return closedNode(entry, server, found ? found.state === 'open' ? 'missing' : found.state : problem)
  })
}

function closedNode({ id, name = id }: Connected, server: string, problem: Problem): Node {
  return { id, name, path: server + '/' + name, kind: 'folder', access: 'view', modified: 0, problem }
}

/** Which folder was at a path, so a page can follow it when it is renamed or moves to another server. */
const seen = new Map<string, string>()

/** The folder that keeps you from something inside it. */
export function findClosed(root: Node, path: string) {
  return root.children?.find(child => child.problem && path.startsWith(child.path + '/'))
}

/** Finds the present path of something inside a folder that has an ID. */
export function findMoved(root: Node, path: string) {
  const [server, name, ...rest] = path.split('/')
  // A folder that was just connected is known by its ID until its server has told the name.
  const id = seen.get(server + '/' + name) ?? name
  const items = flatten(root)
  // The same goes for the file of a server.
  if (name === server + '.server') {return items.find(child => child.kind === 'server' && child.path.startsWith(server + '/'))?.path}
  const folder = items.find(child => child.id !== undefined && child.id === id)
  if (!folder || folder.path === server + '/' + name) {return undefined}
  return folder.problem ? folder.path : [folder.path, ...rest].join('/')
}

/** A folder that someone shared with you, and that you have not answered yet. */
export interface Invitation { id: string; name: string; owner: string; server: string }

const invited = new Map<string, { until: number; found?: Invitation }>()

/** The website only says where. What the folder is called, and whether it is open to you, comes from its server. */
async function readInvitations(me: string, waiting: Array<FolderPlace>, connected: Array<Connected>, own: Set<string>): Promise<Array<Invitation>> {
  const found = await Promise.all(waiting.map(async ({ id, server, address }) => {
    if (own.has(server)) {return undefined}
    if (connected.some(entry => entry.id === id)) {
      await endInvitation(id)
      return undefined
    }
    const known = invited.get(me + id)
    if (known && known.until > Date.now()) {return known.found}
    if (!ownerCodeOf(server)) {setServer(server, { address, owner: '' })}
    const { answer } = await answerFrom(server, () => read('connect', server, 'folders=' + id, patience))
    const node = answer?.folders[0].node
    const next = answer && node ? { id, server, name: node.name, owner: answer.owner } : undefined
    invited.set(me + id, { until: Date.now() + 30_000, found: next })
    return next
  }))
  return found.flatMap(invitation => invitation ?? [])
}

export async function endInvitation(folder: string) {
  await changeAccount('invite-end', { folder })
  forgetPlaces()
}

export async function acceptInvitation(me: string, { id, name, owner, server }: Invitation) {
  connect(me, [{ id, name, owner, key: ownerCodeOf(server) }])
  await endInvitation(id)
  return server + '/' + id
}

export interface Root { node: Node; home: string; servers: Array<Place>; folder: LocalFolder; invitations: Array<Invitation> }

/** What only this computer has. Copies of what servers have come from the servers. */
async function loadFolder({ state }: LocalFolder, me: string): Promise<Array<Node>> {
  setServer(localPlace, { address: '', owner: me })
  if (state !== 'ready') {return []}
  return arrange((await describeFolder()).map(node => node.kind === 'server' ? { ...node, problem: 'setup' as const } : node), localPlace)
}

/** What you shared from inside a folder of this computer still shows there. A server never learns about that folder. */
function putInPlace(local: Array<Node>, own: Array<Node>) {
  const root: Node = { name: '/', path: '', kind: 'folder', access: 'edit', modified: 0, children: [...local] }
  for (const node of own) {
    const { place = [] } = knownCopies().find(copy => copy.own && copy.path === node.path) ?? {}
    let folder: Node | undefined = root
    for (const name of place.slice(0, -1)) {folder = folder?.children?.find(child => child.kind === 'folder' && child.name === name && isLocal(child))}
    const { children } = folder ?? root
    children?.push(node)
  }
  return root.children ?? []
}

/** Your root folder: what is on your servers, and the folders of others you connected to. */
export async function loadRoot(me: string): Promise<Root> {
  const connected = readConnected(me)
  const asked = Date.now()
  const folder = await findFolder(me)
  let certain = true
  const { servers, folders, invitations: waiting } = await findPlaces(me, connected.map(({ id }) => id)).catch((error: unknown) => {
    // Your own files need nobody else.
    if (!isUnreachable(error) || !['ready', 'locked', 'missing'].includes(folder.state)) {throw error}
    certain = false
    return { servers: [], folders: [], invitations: [] }
  })
  for (const { id, address } of servers) {setServer(id, { address, owner: me, codes: [myCode()] })}
  const own = new Set(servers.map(({ id }) => id))
  const byServer = new Map<string, Array<Connected>>()
  const lost: Array<Node> = []
  for (const entry of connected) {
    const place = folders.find(({ id }) => id === entry.id)
    if (!place) {
      lost.push(closedNode(entry, entry.id, 'missing'))
      continue
    }
    // Your own folder is in the root folder already.
    if (own.has(place.server)) {continue}
    const before = byServer.get(place.server) ?? []
    before.push(entry)
    byServer.set(place.server, before)
    const codes = before.flatMap(({ key: code }) => code ?? [])
    setServer(place.server, { address: place.address, owner: before.find(({ owner }) => owner)?.owner ?? '', codes: codes.length === before.length ? codes : undefined })
  }
  const [local, ownChildren, others] = await Promise.all([
    loadFolder(folder, me),
    Promise.all(servers.map(server => loadServer(server, me))),
    Promise.all([...byServer].map(([server, entries]) => loadConnected(server, entries, me))),
  ])
  rememberNames(me, connected)
  const file: Array<Node> = connected.length ? [{ name: foldersFile, path: foldersFile, kind: 'folders', access: 'view', modified: 0 }] : []
  const children = arrange([...putInPlace(local, ownChildren.flat()), ...others.flat(), ...lost, ...file], '')
  const all = usesFolder(me) ? [...servers, { id: localPlace, address: '' }] : servers
  for (const { id, path } of children.flatMap(child => [child, ...flatten(child)])) {if (id && !path.endsWith('/' + id)) {seen.set(path, id)}}
  const invitations = await readInvitations(me, waiting, connected, own)
  const root: Root = { invitations, node: { name: '/', path: '', kind: 'folder', access: 'edit', modified: 0, children }, home: all[0]?.id ?? '', servers: all, folder }
  if (folder.state === 'ready' && certain) {void keepCopies(me, root, asked)}
  return root
}

/** Someone may have connected or disconnected a folder while the servers answered. */
function rememberNames(me: string, seen: Array<Connected>) {
  const now = readConnected(me)
  const next = now.map(entry => {
    const { name = entry.name, owner = entry.owner, key: code } = seen.find(({ id }) => id === entry.id) ?? {}
    return { ...entry, name, owner, key: entry.key ?? code }
  })
  if (serialize(next) !== serialize(now)) {writeConnected(me, next)}
}

/** Takes over a server with the key it shows. From then on it only accepts you as its owner. With a new key of your own, it keeps everything. */
export async function connectServer({ name, address, key: code }: { name: string; address: string; key: string }) {
  const greeting = await greet(address)
  const { servers } = await readAccount('places', { folders: '' })
  const mine = servers.find(server => server.address === address)?.id
  const id = mine ?? (await changeAccount('server-add', { address, key: greeting.key })).id
  try {await claimServer(address, { greeting, id, code, name })}
  catch (error) {
    if (!mine) {await changeAccount('server-remove', { id })}
    throw error
  }
  if (mine && !address.startsWith('/')) {await changeAccount('server-address', { id, address, key: greeting.key })}
  wake(id)
  return id
}

/** Starts a server inside the app, on the computer that runs it. */
export async function startHere(name: string) {
  const { id, code = '' } = await changeAccount('server-add', { local: true })
  forgetPlaces()
  await connectServer({ name, address: '/servers/' + id, key: code })
}

/** Connects by an ID or link, and returns where the folder is. */
export async function connectTo(me: string, text: string) {
  const { id, from, once } = readInvite(text)
  if (!id) {throw new ApiError(400, 'A folder ID looks like R4T8-K2M9. Ask the person who shares it.')}
  const { servers, folders: [place] } = await readAccount('places', { folders: id })
  if (!place) {throw new ApiError(404, 'No folder has the ID ' + id + '. Ask the person who shares it.')}
  resting.delete(place.server)
  if (!servers.some(server => server.id === place.server)) {
    const code = readConnected(me).find(entry => entry.id === id)?.key ?? from
    setServer(place.server, { address: place.address, owner: '', codes: code ? [code] : undefined })
    if (once) {await change('join', place.server, { folder: id, once })}
    connect(me, [{ id, key: code }])
  }
  return { id, server: place.server }
}

/** Gives a server the keys of people on a list that someone wrote by hand. Without them nobody gets in with those names. */
export async function teachKeys(folder: string, people: People) {
  const names = people.members.filter(({ here, access, key: known }) => here && access !== 'none' && !known).map(({ username }) => username)
  if (!names.length) {return people}
  let answer = people
  const { people: found } = await readAccount('people', { names: names.join(',') })
  for (const { username, key: theirs } of found) {answer = await change('people', folder, { person: username, key: theirs })}
  return answer
}

/** Adds someone by their username. They see it in their app. The server takes the key that the website names, until you compare codes. */
export async function addPerson(folder: string, name: string, access: Access) {
  const { people: [person] } = await readAccount('people', { names: name })
  if (!person) {throw new ApiError(404, 'No account is called “' + name + '”. Ask them for their exact username.')}
  const people = await change('people', folder, { person: person.username, access, key: person.key })
  if (people.invite && access !== 'none') {await changeAccount('invite', { folder: people.invite.id, person: person.username })}
  return people
}

/** Lets people into a folder of your root. A folder gets its ID the first time. */
export async function share(path: string) {
  const { needsId } = await change('share', path, {})
  if (needsId) {
    const { id } = await changeAccount('folder-add', { server: serverOf(path) })
    await change('share', path, { id })
  }
  const { invite, members } = await teachKeys(path, await read('people', path))
  if (!invite) {return}
  for (const { username, access } of members) {
    if (access !== 'none') {await changeAccount('invite', { folder: invite.id, person: username })}
  }
}

/**
 * Moves an item of your root folder to another of your servers. A shared folder keeps its ID, people and password.
 * The original stays in the trash of the old server. On this computer it becomes the copy of what the server has.
 */
export async function moveToServer(me: string, node: Node, server: string): Promise<string> {
  if (server !== localPlace && serverOf(node.path) !== localPlace) {return moveBetween(node, server)}
  // Meanwhile nothing may mistake a half finished move for something new, or for something deleted.
  return navigator.locks.request(copiesLock(me), () => server === localPlace ? bringHome(node) : moveBetween(node, server))
}

async function moveBetween(node: Node, server: string) {
  const to = server + '/' + node.name
  const taken = (await read('tree', server)).children.some(child => child.name.toLowerCase() === node.name.toLowerCase())
  if (taken) {throw new ApiError(409, 'That server already has “' + node.name + '”. Rename one of them first.')}
  // Their IDs would not come along.
  const within = flatten(node).find(({ id }) => id !== undefined)
  if (within) {throw new ApiError(409, 'Stop sharing “' + within.name + '” inside it first.')}
  // From here on nobody else can change it, so nothing gets lost between copying and deleting.
  const settings = node.kind === 'folder' ? await change('handover', node.path, {}) : {}
  let copied = false
  try {
    const { files } = await read('contents', node.path)
    for (const { path, folder } of files) {
      const inside = path.map(name => '/' + name).join('')
      if (folder) {await makeFolders(to, path)}
      else {await copyFile(node.path + inside, to + inside)}
      copied = true
    }
    if (settings.id) {
      await change('share', to, settings)
      await changeAccount('folder-move', { id: settings.id, server })
    }
  } catch (error) {
    if (settings.id) {await change('share', node.path, settings)}
    if (copied) {await change('delete', to, {})}
    throw error
  }
  if (serverOf(node.path) === localPlace) {await adopt(node.path.split('/').slice(1), to)}
  else {await change('delete', node.path, {})}
  forgetPlaces()
  return to
}

/** Takes something off a server, so only this computer has it. The server keeps the original in its trash. */
async function bringHome(node: Node) {
  if (node.id) {throw new ApiError(409, 'Stop sharing “' + node.name + '” first, because nobody else could reach it here.')}
  const failed = await copyNow(node)
  if (failed.length) {throw new ApiError(500, 'This cannot be kept on this computer: ' + failed.join(', '))}
  // Untied first: a copy whose original is gone would be deleted too.
  const place = await release(node.path)
  try {await change('delete', node.path, {})}
  catch (error) {
    await adopt(place, node.path)
    throw error
  }
  return [localPlace, ...place].join('/')
}

/** Copies a folder of this computer to your server and lets others in. */
export async function shareFromHere(me: string, node: Node, server: string) {
  const to = await moveToServer(me, node, server)
  await share(to)
  return to
}

async function makeFolders(top: string, names: Array<string>) {
  for (let depth = 0; depth <= names.length; depth++) {
    try {await change('create', [top, ...names.slice(0, depth)].join('/'), { folder: true })}
    catch (error) {if (!(error instanceof ApiError) || error.status !== 409) {throw error}}
  }
}
