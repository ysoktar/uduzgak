import { messagesFile, parseMessages } from '../shared/chat-log.mjs'
import type { Message } from '../shared/chat-log.mjs'
import { freeName, splitName } from '../shared/file-kinds.mjs'
import { isUnreachable, ownerOf, readMessages, readOriginal } from './api'
import type { Node } from './api'
import { folderAt, list, moveAt, readAt, removeAt, removeEmpty, writeAt } from './folder'
import type { Folder } from './folder'
import { copiesChangedAt, copiesLock, knownCopies, loadCopies, localPlace, moveWithCopies, openFolder, saveCopies } from './local'
import type { Copy } from './local'
import { flatten } from './workspace'

/**
 * Keeps a copy of everything on servers in the folder on this computer: your own next to your other files,
 * and those of others in "From <owner>". What someone changed in a copy by hand is never overwritten.
 */

interface Wanted { path: string; from: string; get: (before?: Blob) => Promise<Blob> }

export interface CopyState { busy: boolean; failed: Array<string>; at?: number }

let state: CopyState = { busy: false, failed: [] }
export function copyState() {return state}

/** A folder without files still has to be there. */
const emptyFolder = 'folder'

async function wholeChat(path: string, before?: Blob) {
  const known: Array<Message> = before ? parseMessages(await before.text()) : []
  const last = known.at(-1)?.id ?? 0
  const pages = [await readMessages(path)]
  // Only what arrived since the last copy.
  while (pages[0].more && pages[0].messages[0].id > last + 1) {pages.unshift(await readMessages(path, pages[0].messages[0].id))}
  const newer = pages.flatMap(({ messages }) => messages)
  return [...known.filter(({ id }) => id < (newer[0]?.id ?? Number.MAX_SAFE_INTEGER)), ...newer]
}

/** The files of an item by their place inside it. */
function wantedOf(top: Node, own: boolean) {
  const wanted = new Map<string, Wanted>()
  function add(node: Node, inside: Array<string>) {
    const place = inside.join('/')
    const from = node.modified + ':' + (node.size ?? '')
    if (node.kind === 'folder') {
      if (!node.children?.length) {wanted.set(place, { path: node.path, from: emptyFolder, get: () => Promise.resolve(new Blob()) })}
      for (const child of node.children ?? []) {add(child, [...inside, child.name])}
    } else if (node.kind === 'chat') {
      wanted.set([...inside, messagesFile].join('/'), { path: node.path, from, get: async before =>
        new Blob([(await wholeChat(node.path, before)).map(post => JSON.stringify(post) + '\n').join('')]) })
    } else if (own || node.kind !== 'people') {
      wanted.set(place, { path: node.path, from, get: () => readOriginal(own ? 'raw' : 'file', node.path) })
    }
  }
  add(top, [])
  return wanted
}

async function sameBytes(a: Blob, b: Blob) {
  if (a.size !== b.size) {return false}
  const [left, right] = (await Promise.all([a.arrayBuffer(), b.arrayBuffer()])).map(data => new Uint8Array(data))
  return left.every((byte, index) => byte === right[index])
}

/** Someone changed the copy itself. Their version stays, under a name that says so. */
async function setAside(root: Folder, place: Array<string>) {
  const folder = place.slice(0, -1)
  const names = new Set((await list(root, folder)).map(({ name }) => name.toLowerCase()))
  const { stem, extension } = splitName(place.at(-1) ?? '')
  const dot = extension ? -1 : stem.lastIndexOf('.')
  const [start, end] = dot > 0 ? [stem.slice(0, dot), stem.slice(dot)] : [stem, extension]
  await moveAt(root, place, [...folder, freeName(start + ' (changed on this computer)' + end, name => names.has(name.toLowerCase()))])
}

async function bring(root: Folder, copy: Copy, inside: string, wanted: Wanted) {
  const place = [...copy.place, ...inside.split('/').filter(Boolean)]
  if (wanted.from === emptyFolder) {
    await folderAt(root, place, true)
    copy.files[inside] = { from: wanted.from, at: 0 }
    return
  }
  const here = await readAt(root, place).catch(() => undefined)
  const known = copy.files[inside]
  const data = await wanted.get(known && here)
  if (!here || !await sameBytes(here, data)) {
    if (here && here.lastModified !== known?.at) {await setAside(root, place)}
    await writeAt(root, place, data)
  }
  copy.files[inside] = { from: wanted.from, at: (await readAt(root, place)).lastModified }
}

/** Forgets a file the server no longer has, and deletes it unless someone changed it here. */
async function drop(root: Folder, copy: Copy, inside: string) {
  const place = [...copy.place, ...inside.split('/').filter(Boolean)]
  const { from, at } = copy.files[inside]
  const here = from === emptyFolder ? undefined : await readAt(root, place).catch(() => undefined)
  if (here?.lastModified === at) {await removeAt(root, place)}
  delete copy.files[inside]
  await removeEmpty(root, from === emptyFolder ? place : place.slice(0, -1))
}

/** Files that came with chat messages. Their names never change, so one copy is enough. */
async function bringAttachments(root: Folder, copy: Copy, node: Node, inside: Array<string>, failed: Array<string>): Promise<Set<string>> {
  const kept = new Set<string>()
  if (node.kind === 'chat') {
    const messages = parseMessages(await (await readAt(root, [...copy.place, ...inside, messagesFile])).text())
    for (const { filename } of messages) {
      if (!filename) {continue}
      const place = [...inside, filename].join('/')
      kept.add(place)
      const path = node.path + '/' + filename
      if (!copy.files[place]) {await attempt(path, failed, () => bring(root, copy, place, { path, from: 'attachment', get: () => readOriginal('file', path) }))}
    }
  }
  for (const child of node.children ?? []) {
    for (const place of await bringAttachments(root, copy, child, [...inside, child.name], failed).catch(() => [])) {kept.add(place)}
  }
  return kept
}

/** One file that cannot be copied, because Windows does not allow its name for example, must not stop the others. */
async function attempt(path: string, failed: Array<string>, action: () => Promise<void>) {
  try {await action()}
  catch (error) {
    if (isUnreachable(error)) {throw error}
    failed.push(path.split('/').slice(1).join('/'))
  }
}

async function copyItem(root: Folder, copy: Copy, node: Node, own: boolean, failed: Array<string>) {
  const wanted = wantedOf(node, own)
  const spelled = new Set<string>()
  let changed = false
  for (const [inside, file] of wanted) {
    // A server on Linux can have both "Plan.md" and "plan.md". Here they would be one file.
    if (spelled.has(inside.toLowerCase())) {
      failed.push(file.path.split('/').slice(1).join('/'))
      continue
    }
    spelled.add(inside.toLowerCase())
    if (copy.files[inside]?.from === file.from) {continue}
    changed = true
    await attempt(file.path, failed, () => bring(root, copy, inside, file))
  }
  if (changed || !copy.node || Object.keys(copy.files).some(inside => !wanted.has(inside) && copy.files[inside].from !== 'attachment')) {
    const attachments = await bringAttachments(root, copy, node, [], failed)
    for (const inside of Object.keys(copy.files)) {
      if (!wanted.has(inside) && !attachments.has(inside)) {await drop(root, copy, inside)}
    }
    changed = true
  }
  if (JSON.stringify(copy.node) !== JSON.stringify(node)) {
    copy.node = node
    changed = true
  }
  return changed
}

async function placeFor(root: Folder, node: Node, own: boolean, copies: Array<Copy>) {
  const folder = own ? [] : ['From ' + ownerOf(node.path)]
  const taken = new Set((await list(root, folder).catch(() => [])).map(({ name }) => name.toLowerCase()))
  for (const { place } of copies) {if (place.length === folder.length + 1 && (own || place[0] === folder[0])) {taken.add(place.at(-1)?.toLowerCase() ?? '')}}
  return [...folder, freeName(node.name, name => taken.has(name.toLowerCase()))]
}

/** Called after every look at the servers. Compares first, so it does nothing when nothing changed. */
export async function keepCopies(me: string, { node, servers }: { node: Node; servers: Array<{ id: string }> }, asked: number) {
  if (state.busy) {return}
  state = { ...state, busy: true }
  const failed: Array<string> = []
  try {
    // One tab at a time.
    await navigator.locks.request(copiesLock(me), { ifAvailable: true }, async lock => {if (lock && asked > copiesChangedAt()) {await copyAll(node, servers, failed, asked)}})
    state = { busy: false, failed, at: Date.now() }
  } catch (error) {
    state = { ...state, busy: false }
    if (!isUnreachable(error)) {reportError(error)}
  }
}

/** A shared folder was renamed or moved to another server, which only its ID tells. The copy stays where it is. */
async function follow(root: Folder, copy: Copy, children: Array<Node>) {
  const id = copy.node?.id
  const node = id ? children.find(child => child.id === id && !child.problem && !child.copy) : undefined
  if (!node || node.path === copy.path) {return}
  const place = [...copy.place.slice(0, -1), node.name]
  const free = place.join('/') !== copy.place.join('/') && !(await list(root, place.slice(0, -1))).some(({ name }) => name === node.name)
  if (free) {await moveWithCopies(root, copy.place, place)}
  await saveCopies(root, knownCopies().map(entry => entry.path === copy.path ? { ...entry, path: node.path } : entry))
}

async function copyAll(root: Node, servers: Array<{ id: string }>, failed: Array<string>, asked: number) {
  const folder = openFolder()
  // Another tab may have changed them.
  await loadCopies(folder)
  const own = new Set(servers.map(({ id }) => id))
  // Whatever is at the top of a server, also when it shows inside a folder of this computer.
  const children = flatten(root).filter(({ path }) => path.split('/').length === 2)
  const answering = new Set(children.filter(node => node.kind === 'server' && node.problem !== 'offline').map(node => node.path.split('/')[0]))
  for (const copy of knownCopies()) {await follow(folder, copy, children)}
  const here = structuredClone(knownCopies())
  const kept: Array<Copy> = []
  let changed = false
  for (const copy of here) {
    const [server] = copy.path.split('/')
    // A folder of someone else may be unreachable for a while, or for good. Then the copy is all there is.
    const present = children.some(node => node.path === copy.path || (node.problem && node.id && node.id === copy.node?.id))
    if (copy.since > asked || (own.has(server) ? present || !answering.has(server) : present)) {
      kept.push(copy)
      continue
    }
    changed = true
    // Your server is gone, so these files are yours again. Otherwise the item is gone, and so is its copy.
    const mine = copy.own && !own.has(server)
    if (!mine) {for (const inside of Object.keys(copy.files)) {await drop(folder, copy, inside)}}
  }
  if (changed) {await saveCopies(folder, kept)}
  for (const node of children) {
    const [server] = node.path.split('/')
    if (server === localPlace || node.problem || node.copy || ['server', 'folders'].includes(node.kind)) {continue}
    let copy = kept.find(({ path }) => path === node.path)
    if (!copy) {
      copy = { path: node.path, place: await placeFor(folder, node, own.has(server), kept), own: own.has(server), files: {}, since: Date.now() }
      kept.push(copy)
      // From now on it is known as a copy, also when this stops halfway.
      await saveCopies(folder, kept)
    }
    try {if (await copyItem(folder, copy, node, own.has(server), failed)) {await saveCopies(folder, kept)}}
    catch (error) {
      await saveCopies(folder, kept)
      if (!isUnreachable(error)) {throw error}
    }
  }
}

/** Brings one item of your server here completely, for taking it off. The caller holds the lock. */
export async function copyNow(node: Node) {
  const folder = openFolder()
  // Another tab may have changed them.
  await loadCopies(folder)
  const copies = structuredClone(knownCopies())
  let copy = copies.find(({ path }) => path === node.path)
  if (!copy) {
    copy = { path: node.path, place: await placeFor(folder, node, true, copies), own: true, files: {}, since: Date.now() }
    copies.push(copy)
  }
  const failed: Array<string> = []
  await copyItem(folder, copy, node, true, failed)
  await saveCopies(folder, copies)
  return failed
}
