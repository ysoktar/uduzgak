import { messagesFile, nextMessage, pageOf, parseMessages } from '../shared/chat-log.mjs'
import type { Message } from '../shared/chat-log.mjs'
import { freeName, kindOf, portableUploadName, validName } from '../shared/file-kinds.mjs'
import { checkPlace, insideChat, reject, taskFields } from '../shared/rules.mjs'
import { editTasks, parseTasks } from '../shared/task-list.mjs'
import type { TaskEdit } from '../shared/task-list.mjs'
import type { Node, Payload } from './api'
import { checkFree, describe, folderAt, kindAt, list, moveAt, readAt, writeAt } from './folder'
import type { Folder } from './folder'

/**
 * Your files, in an ordinary folder on this computer that you picked. They need no server.
 * It also has a copy of everything that is on servers, which opens when they do not answer.
 */

/** Stands for the server in paths of what only this computer has. */
export const localPlace = 'local'

export interface LocalFolder {
  /** "locked" until the person lets the browser use it again, and "missing" when it was moved or deleted. */
  state: 'unsupported' | 'none' | 'locked' | 'missing' | 'ready'
  name?: string
}

declare global {
  interface Window {
    /** Only Chrome and Edge on a computer have this. */
    showDirectoryPicker?: (options: { id: string; mode: 'readwrite'; startIn: 'documents' }) => Promise<FileSystemDirectoryHandle>
  }
  interface FileSystemDirectoryHandle {
    queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>
    requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>
  }
}

const folderName = 'uduzgak'

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, refuse) => {
    const request = indexedDB.open('uduzgak', 1)
    request.addEventListener('upgradeneeded', () => request.result.createObjectStore('folders'))
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => refuse(request.error ?? new Error('No storage')))
  })
}

async function store<Result>(mode: IDBTransactionMode, use: (folders: IDBObjectStore) => IDBRequest<Result>): Promise<Result> {
  const db = await openStore()
  try {
    return await new Promise((resolve, refuse) => {
      const request = use(db.transaction('folders', mode).objectStore('folders'))
      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => refuse(request.error ?? new Error('No storage')))
    })
  } finally {db.close()}
}

/** Remembered in a place the page can read at once, so it opens without the account service. */
function key(me: string) {return 'uduzgak.local.' + me}
export function usesFolder(me: string) {return localStorage.getItem(key(me)) !== null}

let person = ''
let folder: Folder | undefined

export async function forgetFolder(me: string) {
  await store('readwrite', folders => folders.delete(me))
  localStorage.removeItem(key(me))
  folder = undefined
  copies = []
}

async function keep(me: string, next: Folder) {
  copies = []
  copiesAt = 0
  await store('readwrite', folders => folders.put(next, me))
  localStorage.setItem(key(me), next.name)
  person = me
  folder = next
}

/** Asks for a folder, the first time, or for permission to use it again. Needs a click. Returns false when the person cancels. */
export async function chooseFolder(me: string, another = false): Promise<boolean> {
  // Another person may have been signed in here before.
  const known = person === me ? folder : undefined
  if (known && !another) {
    const allowed = await known.requestPermission?.({ mode: 'readwrite' }) ?? 'granted'
    if (allowed !== 'granted') {return false}
    // It may be gone from the disk, and then a click can choose another one.
    if (await isThere(known)) {return true}
  }
  if (!window.showDirectoryPicker) {return reject(400, 'This browser cannot keep files in a folder. Use Chrome or Edge on a computer, or set up a server.')}
  let picked: Folder
  try {picked = await window.showDirectoryPicker({ id: folderName, mode: 'readwrite', startIn: 'documents' })}
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {return false}
    throw error
  }
  await keep(me, await ownFolder(picked))
  return true
}

/** Someone who picks "Documents" does not mean that everything in it is part of uduzgak. */
async function ownFolder(picked: Folder) {
  const found = await list(picked, [])
  const ours = !found.length || picked.name.toLowerCase() === folderName || found.some(({ kind }) => kind === 'server')
  return ours ? picked : picked.getDirectoryHandle(folderName, { create: true })
}

async function isThere(candidate: Folder) {
  try {
    await list(candidate, [])
    return true
  } catch {return false}
}

function isFolderHandle(value: unknown): value is Folder {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'directory'
}

/** Where your folder stands right now. */
export async function findFolder(me: string): Promise<LocalFolder> {
  if (person !== me) {
    person = me
    folder = undefined
    copies = []
    copiesAt = 0
    if (usesFolder(me)) {folder = await store<unknown>('readonly', folders => folders.get(me)).then(kept => isFolderHandle(kept) ? kept : undefined).catch(() => undefined)}
  }
  if (!folder) {return { state: window.showDirectoryPicker ? 'none' : 'unsupported' }}
  const { name } = folder
  if ((await folder.queryPermission?.({ mode: 'readwrite' }) ?? 'granted') !== 'granted') {return { state: 'locked', name }}
  try {
    await list(folder, [])
    await loadCopies(folder)
    return { state: 'ready', name }
  }
  catch {return { state: 'missing', name }}
}

export function openFolder() {
  return folder ?? reject(409, 'Let the browser use your folder first. “This computer” at the bottom left does that.')
}

export async function describeFolder() {
  // The folders with what others share are only copies.
  return folder ? describe(folder, copies.map(({ own, place }) => own ? place.join('/') : place[0])) : []
}

/** Something in the root folder that a server has, and where its copy is. */
export interface Copy {
  /** Where it is for the app, starting with the server. */
  path: string
  place: Array<string>
  /** From a server of yours, so it can be anywhere among your files. */
  own: boolean
  /** What the server said about it last. Missing until everything is copied once. */
  node?: Node
  /** By place inside it: which version of the server this is, and when it was written here. */
  files: Record<string, { from: string; at: number }>
  /** When it became a copy. What a tab heard from the server before that says nothing about it. */
  since: number
}

const copiesFile = ['.uduzgak', 'copies.json']
let copies: Array<Copy> = []
let copiesAt = 0
let saves = 0
/** When something last became a copy or stopped being one. What servers said before that is out of date. */
let changedAt = 0
export function copiesChangedAt() {return changedAt}

/** Another tab may have written it. */
export async function loadCopies(root: Folder) {
  const before = saves
  const file = await readAt(root, copiesFile).catch(() => undefined)
  if (file?.lastModified === copiesAt) {return}
  const found = file ? parseCopies(await file.text()) : []
  // This tab saved a newer list in the meantime.
  if (saves !== before) {return}
  copiesAt = file?.lastModified ?? 0
  copies = found
}

function parseCopies(text: string): Array<Copy> {
  try {
    // eslint-disable-next-line typescript/no-unsafe-type-assertion -- only this file writes it
    return (JSON.parse(text) as { copies: Array<Copy> }).copies
  } catch {return []}
}

export function knownCopies() {return copies}

export async function saveCopies(root: Folder, next: Array<Copy>) {
  copies = next
  saves++
  await writeAt(root, copiesFile, JSON.stringify({ copies }) + '\n')
  copiesAt = (await readAt(root, copiesFile)).lastModified
  saves++
}

/** From now on a server has it, and what is here is the copy. */
export function copiesLock(me: string) {return 'uduzgak.copies.' + me}

export async function adopt(place: Array<string>, path: string) {
  await saveCopies(openFolder(), [...copies, { path, place, own: true, files: {}, since: Date.now() }])
  changedAt = Date.now()
}

/** The server no longer has it, so what is here is all there is. Returns where it is. */
export async function release(path: string) {
  const copy = copies.find(entry => entry.path === path)
  await saveCopies(openFolder(), copies.filter(entry => entry !== copy))
  changedAt = Date.now()
  return copy?.place ?? []
}

/** Your shared folders that are inside this one. */
function copiesIn(path: Array<string>) {
  return copies.filter(({ own, place }) => own && place.length > path.length && path.every((name, index) => name === place[index]))
}

/** Moving files here makes them look changed, so this notes their new times. */
async function movedTo(root: Folder, copy: Copy, place: Array<string>, unchanged: Set<string>): Promise<Copy> {
  const files = { ...copy.files }
  for (const inside of unchanged) {
    files[inside] = { ...files[inside], at: (await readAt(root, [...place, ...inside.split('/').filter(Boolean)])).lastModified }
  }
  return { ...copy, place, files }
}

async function unchangedIn(root: Folder, { place, files }: Copy) {
  const unchanged = new Set<string>()
  for (const [inside, { at }] of Object.entries(files)) {
    const file = at ? await readAt(root, [...place, ...inside.split('/').filter(Boolean)]).catch(() => undefined) : undefined
    if (file?.lastModified === at) {unchanged.add(inside)}
  }
  return unchanged
}

/** Moves something in the folder, and the copies in it with it. The caller holds the lock of the copies. */
export async function moveWithCopies(root: Folder, from: Array<string>, to: Array<string>) {
  const affected = copies.filter(({ place }) => place.length >= from.length && from.every((name, index) => name === place[index]))
  const unchanged = new Map<Copy, Set<string>>()
  for (const copy of affected) {unchanged.set(copy, await unchangedIn(root, copy))}
  await moveAt(root, from, to)
  if (!affected.length) {return}
  const next: Array<Copy> = []
  for (const copy of copies) {
    const same = unchanged.get(copy)
    next.push(same ? await movedTo(root, copy, [...to, ...copy.place.slice(from.length)], same) : copy)
  }
  await saveCopies(root, next)
}

/** Puts the copy of a shared folder into another folder on this computer. Nothing changes for the others. */
export async function relocate(me: string, path: string, folderPath: string) {
  await navigator.locks.request(copiesLock(me), async () => {
    const root = openFolder()
    await loadCopies(root)
    const copy = copies.find(entry => entry.path === path && entry.own) ?? reject(409, 'It is not copied to this computer yet. Try again in a moment.')
    await moveWithCopies(root, copy.place, [...folderPath.split('/').slice(1), copy.place.at(-1) ?? ''])
    changedAt = Date.now()
  })
}

function asCopy(node: Node): Node {
  return { ...node, access: 'view', copy: true, children: node.children?.map(asCopy) }
}

/** What a server had when it last answered. */
export function copiesFrom(server: string) {
  return copies.flatMap(({ path, node }) => node && path.startsWith(server + '/') ? [asCopy(node)] : [])
}

/** Answers for a server that does not. Returns nothing when there is no copy. */
export async function answerFromCopy(operation: string, path: string, query: URLSearchParams): Promise<Response | undefined> {
  const copy = copies.find(entry => path === entry.path || path.startsWith(entry.path + '/'))
  if (!folder || !copy || !['text', 'list', 'chat', 'file'].includes(operation)) {return undefined}
  const inside = path.slice(copy.path.length + 1).split('/').filter(Boolean)
  try {return respond(await readLocal(folder, operation, [...copy.place, ...inside], query))}
  catch {return undefined}
}

function respond(answer: unknown) {
  // eslint-disable-next-line @nkzw/no-instanceof -- a file needs no other mark
  return answer instanceof Blob ? new Response(answer) : Response.json(answer)
}

async function revisionOf(data: ArrayBuffer) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  // The same as on a server, so an open text does not notice which of them answers.
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

async function readText(root: Folder, path: Array<string>) {
  const file = await readAt(root, path)
  if (file.size > 1024 * 1024) {reject(413, 'This file is too large to edit here. Download it instead.')}
  const data = await file.arrayBuffer()
  return { content: new TextDecoder().decode(data), revision: await revisionOf(data) }
}

async function readMessages(root: Folder, path: Array<string>): Promise<Array<Message>> {
  return parseMessages(await (await readAt(root, [...path, messagesFile])).text())
}

async function contents(root: Folder, path: Array<string>, inside: Array<string> = []): Promise<Array<{ path: Array<string>; folder?: boolean }>> {
  const kind = await kindAt(root, [...path, ...inside])
  if (kind !== 'folder' && kind !== 'chat') {return [{ path: inside }]}
  const entries = await list(root, [...path, ...inside])
  if (!entries.length) {return [{ path: inside, folder: true }]}
  return (await Promise.all(entries.map(({ name }) => contents(root, path, [...inside, name])))).flat()
}

async function put(root: Folder, path: Array<string>, { name = '', body }: Payload) {
  const names = new Set((await list(root, path)).map(entry => entry.name.toLowerCase()))
  const free = freeName(portableUploadName(name), taken => names.has(taken.toLowerCase()))
  await writeAt(root, [...path, free], body)
  return free
}

async function post(root: Folder, path: Array<string>, me: string, content: Partial<Message>) {
  const file = await readAt(root, [...path, messagesFile])
  const text = await file.text()
  const { post: message, line } = nextMessage(parseMessages(text), me, content)
  await writeAt(root, [...path, messagesFile], text + line)
  return message
}

const needsServer = 'This needs a server. Share the folder first.'

function readLocal(root: Folder, operation: string, path: Array<string>, query: URLSearchParams): Promise<object> {
  switch (operation) {
    case 'text': return readText(root, path)
    case 'list': return readAt(root, path).then(async file => ({ tasks: parseTasks(await file.text()) }))
    case 'chat': return readMessages(root, path).then(posts => ({ ...pageOf(posts, Number(query.get('before') ?? Number.MAX_SAFE_INTEGER)), meeting: 0 }))
    case 'contents':
      checkOnlyHere(path)
      return contents(root, path).then(files => ({ files }))
    case 'tree': return describe(root).then(children => ({ version: Number.MAX_SAFE_INTEGER, children }))
    case 'file':
    case 'raw': return readAt(root, path)
    default: return reject(503, needsServer)
  }
}

/** Kept while the page is open. Older ones are still in the folder ".trash". */
const deleted = new Map<string, Array<string>>()

/** What a .server file on this computer says before a server is connected. */
export async function readAddress(name: string) {
  const text = await (await readAt(openFolder(), [name])).text()
  try {
    // eslint-disable-next-line typescript/no-unsafe-type-assertion -- checked in the next line
    const { address } = JSON.parse(text) as { address?: unknown }
    return typeof address === 'string' ? address : ''
  } catch {return ''}
}

export function writeAddress(name: string, address: string) {
  return writeAt(openFolder(), [name], JSON.stringify({ address, folders: [] }, null, 2) + '\n')
}

async function changeText(root: Folder, path: Array<string>, { content, revision }: { content: string; revision: string }) {
  if ((await readText(root, path)).revision !== revision) {reject(409, 'Someone else changed this file.')}
  await writeAt(root, path, content)
  return { revision: await revisionOf(new TextEncoder().encode(content).buffer) }
}

async function changeList(root: Folder, path: Array<string>, { add, changes, ...edit }: TaskEdit) {
  const text = await (await readAt(root, path)).text()
  const result = editTasks(text, { ...edit, add: add && taskFields(add, { status: 'todo' }), changes: changes && taskFields(changes) })
  if (!result) {return reject(404, 'Someone else changed or removed this task.')}
  await writeAt(root, path, result.text)
  const tasks = parseTasks(result.text)
  return { tasks, id: result.index === undefined ? undefined : tasks[result.index]?.id }
}

async function make(root: Folder, path: Array<string>, { folder: isFolder = false, content = '' }: { folder?: boolean; content?: string }) {
  const kind = kindOf(path.at(-1) ?? '')
  checkPlace(['', ...path], isFolder ? 'folder' : undefined)
  await checkFree(root, path)
  if (isFolder) {await folderAt(root, path, true)}
  else if (kind === 'chat') {await writeAt(root, [...path, messagesFile], '')}
  else if (kind === 'server') {
    if (path.length !== 1) {reject(400, 'The server file stays in the root folder.')}
    if ((await list(root, [])).some(entry => entry.kind === 'server')) {reject(409, 'This folder has a server file already.')}
    await writeAt(root, path, JSON.stringify({ address: '', folders: [] }, null, 2) + '\n')
  } else if (kind === 'file' || kind === 'folders' || kind === 'people') {reject(400, kind === 'people' ? needsServer : 'Choose what to create.')}
  else {await writeAt(root, path, content)}
  return {}
}

async function move(root: Folder, from: Array<string>, to: Array<string>) {
  const kind = await kindAt(root, from) ?? reject(404, 'This is no longer here.')
  if (!from.length || insideChat(['', ...from])) {reject(400, 'This cannot be moved.')}
  if (kind === 'server' && to.length !== 1) {reject(400, 'The server file stays in the root folder.')}
  checkPlace(['', ...to], kind)
  if (kind !== 'folder' && kindOf(to.at(-1) ?? '') !== kind) {reject(400, 'The file type cannot change.')}
  if (to.length > from.length && from.every((name, index) => name === to[index])) {reject(400, 'A folder cannot go inside itself.')}
  await moveWithCopies(root, from, to)
  return {}
}

function checkOnlyHere(path: Array<string>) {
  const [copy] = copiesIn(path)
  if (copy) {reject(409, '“' + copy.place.at(-1) + '” inside it is on a server. Move or delete that first.')}
}

async function remove(root: Folder, path: Array<string>) {
  if (!path.length || insideChat(['', ...path])) {reject(400, 'This cannot be deleted.')}
  checkOnlyHere(path)
  const id = crypto.randomUUID()
  await folderAt(root, ['.trash'], true)
  const place = ['.trash', Date.now() + '-' + id + '-' + path.at(-1)]
  await moveAt(root, path, place)
  deleted.set(id, place)
  return { undo: id }
}

async function restore(root: Folder, path: Array<string>, id: string) {
  const place = deleted.get(id) ?? reject(404, 'This can no longer be undone here. It is still in the folder “.trash”.')
  await moveAt(root, place, path)
  deleted.delete(id)
  return {}
}

type Input = TaskEdit & { content: string; revision: string; folder?: boolean; message: string; to: string; id: string }

async function changeLocal(root: Folder, operation: string, path: Array<string>, payload: Payload, me: string): Promise<object> {
  if (payload.type) {
    switch (operation) {
      case 'file': return { name: await put(root, path, payload) }
      case 'chat': {
        const filename = await put(root, path, payload)
        return post(root, path, me, { filename, size: (await readAt(root, [...path, filename])).size })
      }
      case 'raw': {
        if (path.length > 1) {await folderAt(root, path.slice(0, -1), true)}
        await checkFree(root, path)
        await writeAt(root, path, payload.body)
        return {}
      }
      default: return reject(503, needsServer)
    }
  }
  // Only this app calls this, so the shape is not checked again.
  // eslint-disable-next-line typescript/no-unsafe-type-assertion -- see above
  const input = JSON.parse(String(payload.body)) as Input
  switch (operation) {
    case 'text': return changeText(root, path, input)
    case 'list': return changeList(root, path, input)
    case 'chat': return post(root, path, me, { message: input.message.trim() })
    case 'create': return make(root, path, input)
    case 'move': return move(root, path, input.to.split('/').slice(1))
    case 'delete': return remove(root, path)
    case 'restore': return restore(root, path, input.id)
    case 'handover': return {}
    default: return reject(503, needsServer)
  }
}

/** Answers what a server would answer, from the folder on this computer. */
export async function answerLocally(operation: string, names: Array<string>, query: URLSearchParams, payload?: Payload): Promise<Response> {
  const root = openFolder()
  if (!names.every(validName)) {reject(400, 'That is not a valid path.')}
  const me = person
  // Two tabs may change the same list.
  if (!payload) {return respond(await readLocal(root, operation, names, query))}
  const run = () => navigator.locks.request('uduzgak.folder.' + me, () => changeLocal(root, operation, names, payload, me))
  // Copies inside a folder have to follow it, and nothing may be written to them meanwhile.
  const withCopies = operation === 'delete' || (operation === 'move' && copiesIn(names).length > 0)
  return respond(await (withCopies ? navigator.locks.request(copiesLock(me), run) : run()))
}

