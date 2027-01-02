import type { Message } from '../shared/chat-log.mjs'
import type { FileKind } from '../shared/file-kinds.mjs'
import type { List, TaskEdit } from '../shared/task-list.mjs'
import { codeOf, readGreeting, write, writeClaim, writePass } from '../shared/keys.mjs'
import type { Greeting, Identity, Lock } from '../shared/keys.mjs'
import { serverVersion } from '../shared/version.mjs'
import { answerFromCopy, answerLocally, localPlace } from './local'

export type { Message }
export { codeOf }

export type Access = 'none' | 'view' | 'edit'

export interface Node {
  name: string
  /** Starts with the ID of the server the item is on, then follows the folders. The root folder is empty. */
  path: string
  kind: FileKind | 'folder'
  /** The ID of a folder that is shared through a server. */
  id?: string
  /** Why a connected folder, or one of your servers, cannot be opened right now. */
  problem?: Problem
  /** The server does not answer, and this is the copy on this computer. */
  copy?: boolean
  access: Access
  modified: number
  size?: number
  children?: Array<Node>
  /** What the People file next to this item sets for it. Only its owner sees this. */
  limit?: Access
  /** How many people the folder's own People file lets in. Only its owner sees this. */
  sharedWith?: number
}

/**
 * "setup" is a server file that no server uses yet. "key" means that the server knows you by another key,
 * and "stranger" that it does not belong to the person whose folder this is, as far as their key tells.
 */
export type Problem = 'setup' | 'offline' | 'missing' | 'closed' | 'password' | 'outdated' | 'key' | 'stranger'

/** "embed" is true on the computer that runs the app, which can keep files without a separate server. */
export interface Account {
  username: string | null
  /** Your public key, as the website has it. */
  key?: string
  /** Your secret key, behind a lock. Only comes when you sign in. */
  locked?: string
  /** Optional, and only visible to the person themselves. */
  name?: string | null
  email?: string | null
  /** Whether they opened the link that was sent to that address. */
  confirmed?: boolean
  /** Whether they want an email when someone shares a folder. Only with a confirmed address. */
  news?: boolean
  /** Whether this website can send emails at all. */
  mail?: boolean
  /** The folders a demo user starts with. */
  folders?: Array<{ id: string }>
  embed: boolean
  /** "public" when everyone can use the demo users, and not only people on the computer that runs the app. */
  demo: boolean | 'public'
}

/** Lets one person in. What makes it work is only in the link itself. */
export interface PersonalLink { id: string; gives: Access; until: number }

export interface Invite { id: string; password: boolean; gives: Access; links: Array<PersonalLink> }

/** The name is its place in the root folder of the server. */
export interface Served { name: string; id: string; password: boolean; missing: boolean }

export interface Member {
  username: string
  access: Access
  here: boolean
  /** The key the server knows them by, and how it learned that. "name" means only from the website. Only the owner sees both. */
  key?: string
  via?: 'link' | 'password' | 'code' | 'name'
}

export interface People {
  owner: string
  invalid?: boolean
  /** Only a folder directly in the root folder has one, while it is shared. */
  invite?: Invite
  members: Array<Member>
  everythingElse: Access
  items: Array<{ name: string; kind: Node['kind']; access: Access | null }>
}

export interface Attendee { id: number; author: string; audio: boolean; video: boolean; sdp?: string }

interface Connection { id: string; state: 'open' | 'missing' | 'closed' | 'password' | 'key'; node?: Node; /** Its ID when it is inside other folders, whose names are not told. */ place?: string }

/** Someone else who has the file open. Their cursor is in the version of the text that "revision" names. In other files "spot" says where they are. */
export interface Here { name: string; at?: number; end?: number; revision?: string; spot?: string }

/** What a page has to read again: the file it shows, or everything. */
export type Changed = 'file' | 'tree'

/** What a server answers, by operation. */
interface Answers {
  tree: { version: number; children: Array<Node> }
  connect: { owner: string; folders: Array<Connection> }
  server: { invalid?: boolean; folders: Array<Served> }
  contents: { files: Array<{ path: Array<string>; folder?: boolean }> }
  text: { content: string; revision: string }
  changes: { count: number; changed?: Changed | 'here'; here: Array<Here> }
  list: List & { id?: string }
  chat: { messages: Array<Message>; more: boolean; meeting: number }
  people: People
}

export interface Settings { id?: string; password?: string; gives?: Access; links?: Array<object>; keys?: object }

interface Changes {
  create: { body: { folder?: boolean; content?: string }; answer: object }
  move: { body: { to: string }; answer: object }
  delete: { body: object; answer: { undo: string } }
  restore: { body: { id: string }; answer: object }
  /** When someone else was faster, nothing is saved and their text comes back. */
  text: { body: { content: string; revision: string }; answer: { revision: string; content?: string } }
  here: { body: Omit<Here, 'name'> & { page: string; gone?: true }; answer: object }
  list: { body: TaskEdit; answer: Answers['list'] }
  chat: { body: { message: string }; answer: Message }
  people: { body: { leave: true } | { access?: Access | null; person?: string; item?: string; key?: string; /** You asked them whether it is theirs. */ sure?: true }; answer: People }
  share: { body: Settings | { off: true }; answer: { needsId?: true } }
  handover: { body: object; answer: Settings }
  password: { body: { password: string | null; gives?: Access }; answer: People }
  link: { body: { gives: Access } | { cancel: string }; answer: { once?: string; people: People } }
  join: { body: { folder: string; password: string } | { folder: string; once: string }; answer: object }
}

export interface Place { id: string; address: string }

export interface FolderPlace { id: string; server: string; address: string }

/** What the account service answers. It may be wrong about whose a key or a server is, so those are checked here. */
interface AccountAnswers {
  account: Account
  places: { servers: Array<Place>; folders: Array<FolderPlace>; invitations: Array<FolderPlace & { owner: string }> }
  people: { people: Array<{ username: string; key: string }> }
  reachable: { reachable: boolean }
}

interface AccountChanges {
  'account/login': { body: { username: string; proof: string }; answer: Account }
  'account/register': { body: Lock & { username: string; key: string; recovery: Lock; name: string; email: string }; answer: Account }
  'account/recover': { body: { username: string; proof: string; lock?: Lock }; answer: Account }
  'account/unlock': { body: { current: string }; answer: Account }
  'account/recovery': { body: { current: string; lock: Lock }; answer: Account }
  'account/reset': { body: Lock & { username: string; key: string; recovery: Lock; secret: string }; answer: Account }
  'account/forgot': { body: { name: string }; answer: Account }
  'account/confirm': { body: { secret: string }; answer: Account }
  'account/profile': { body: { name: string }; answer: Account }
  'account/email': { body: { current: string; email: string }; answer: Account }
  'account/email-link': { body: object; answer: Account }
  'account/news': { body: { on: boolean }; answer: Account }
  'account/password': { body: { current: string; lock: Lock }; answer: Account }
  'account/logout': { body: object; answer: Account }
  'server-add': { body: { address: string; key: string } | { local: true }; answer: { id: string; code?: string } }
  'server-address': { body: Place & { key?: string }; answer: object }
  'server-remove': { body: { id: string }; answer: object }
  'folder-add': { body: { server: string }; answer: { id: string } }
  invite: { body: { folder: string; person: string }; answer: object }
  'invite-back': { body: { folder: string; person: string }; answer: object }
  'invite-end': { body: { folder: string }; answer: object }
  'folder-move': { body: { id: string; server: string }; answer: object }
}

/** The only answers come from server/ in this repository, so their shape is not checked again here. */
function answerOf<Answer>(response: Response): Promise<Answer> {
  return response.json()
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let me: Identity | undefined
let onSignedOut = () => {}

interface Known {
  address: string
  owner: string
  /** The codes of who may own it. Without any, this is the first time and everyone may. */
  codes?: Array<string>
}
const servers = new Map<string, Known>()
/** Who a server turned out to belong to, by their key. */
const owners = new Map<string, string>()
/** Servers that did not answer lately. Until they do, the copies on this computer are shown. */
const silent = new Set<string>()
const passes = new Map<string, { answer: Promise<string>; until: number }>()

/** Requests name the account this tab shows, so another tab cannot switch it unnoticed. */
export function setIdentity(identity: Identity | undefined, signedOut: () => void) {
  me = identity
  onSignedOut = signedOut
  servers.clear()
  owners.clear()
  passes.clear()
  silent.clear()
}

function self() {
  if (!me) {throw new ApiError(401, 'You are signed out.')}
  return me
}

/** The short form of your key, which others can compare. */
export function myCode() {return codeOf(self().key)}

export function setServer(id: string, known: Known) {
  const before = servers.get(id)
  if (before && (before.address !== known.address || String(before.codes) !== String(known.codes))) {passes.delete(id)}
  servers.set(id, { ...known, owner: known.owner || (before?.owner ?? '') })
}

/** The code of whoever owns a server, once it has proved that. */
export function ownerCodeOf(server: string) {return owners.get(server)}

export function setSilent(server: string, off: boolean) {
  if (off) {silent.add(server)}
  else {silent.delete(server)}
}

export function isUnreachable(error: unknown) {
  return error instanceof ApiError && (!error.status || error.status >= 500)
}

export function serverOf(path: string) {
  return path.split('/')[0]
}

/** Whose root folder an item is in. */
export function ownerOf(path: string) {
  return servers.get(serverOf(path))?.owner ?? me?.username ?? ''
}

export interface Payload { body: BodyInit; type?: string; name?: string; keepalive?: boolean }

async function request(url: URL, headers: Record<string, string>, payload?: Payload, signal?: AbortSignal): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, {
      method: payload ? 'POST' : 'GET', body: payload?.body, keepalive: payload?.keepalive,
      signal,
      headers: {
        ...headers, ...payload && { 'Content-Type': payload.type ?? 'application/json' },
        ...payload?.name && { 'X-Filename': encodeURIComponent(payload.name) },
      },
    })
  } catch {throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.')}
  if (response.ok) {return response}
  const { error } = await answerOf<{ error?: string }>(response).catch(() => ({ error: undefined }))
  throw new ApiError(response.status, error ?? 'Something went wrong. Try again.')
}

async function askAccounts(operation: string, body?: AccountChanges[keyof AccountChanges]['body']) {
  try {
    return await request(new URL('/api/' + operation, location.href), { 'X-Uduzgak': '1', 'X-Account': me?.username ?? '' }, body && { body: JSON.stringify(body) })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !operation.startsWith('account')) {onSignedOut()}
    throw error
  }
}

export async function readAccount<Name extends keyof AccountAnswers>(operation: Name, query: Record<string, string> = {}): Promise<AccountAnswers[Name]> {
  return answerOf(await askAccounts(operation + '?' + new URLSearchParams(query)))
}

export async function changeAccount<Name extends keyof AccountChanges>(operation: Name, body: AccountChanges[Name]['body']): Promise<AccountChanges[Name]['answer']> {
  return answerOf(await askAccounts(operation, body))
}

const wrongOwner = 421
const outdated = 426

/** Why a server cannot be used, when it did answer. */
export function problemOf(error: unknown): Problem {
  const status = error instanceof ApiError ? error.status : 0
  return status === wrongOwner ? 'stranger' : status === outdated ? 'outdated' : status === 403 ? 'key' : 'offline'
}

/** Asks a server to prove that it has its key, at the address we use. */
export async function greet(address: string): Promise<Greeting> {
  const nonce = crypto.randomUUID()
  const answer: { uduzgak: number; greeting?: string; deed?: string } = await answerOf(await request(new URL(address + '/api/hello?nonce=' + nonce, location.href), {}, undefined, AbortSignal.timeout(6000)))
  if (!answer.greeting || answer.uduzgak < serverVersion) {throw new ApiError(outdated, 'This server needs an update to work with the app.')}
  const greeting = await readGreeting({ greeting: answer.greeting, deed: answer.deed }, { nonce, address })
  return greeting ?? strange()
}

function strange(): never {
  throw new ApiError(wrongOwner, 'This is not the right server. Nothing was sent to it.')
}

/** First the server proves whose it is. Only then it gets to know who you are, in a way that no other server can use. */
async function meetServer(server: string) {
  const { address, codes } = servers.get(server) ?? strange()
  const { id, owner, ownerKey, now } = await greet(address)
  if (!ownerKey || !owner || id !== server) {return strange()}
  const code = codeOf(ownerKey)
  owners.set(server, code)
  if (codes && !codes.includes(code)) {return strange()}
  servers.set(server, { address, codes, owner })
  return writePass(self(), address, now)
}

function passFor(server: string) {
  const known = passes.get(server)
  if (known && known.until > Date.now()) {return known.answer}
  const answer = meetServer(server)
  // The server accepts it for twice as long, so a request never leaves with one about to expire.
  passes.set(server, { answer, until: Date.now() + 5 * 60_000 })
  answer.catch(() => passes.delete(server))
  return answer
}

/** Makes you the owner of a server, with the code that it shows. */
export async function claimServer(address: string, server: { greeting: Greeting; id: string; code: string; name: string }) {
  const { pass, body } = await writeClaim(self(), { address, ...server })
  await request(new URL(address + '/api/claim', location.href), { Authorization: 'Bearer ' + pass }, { body: JSON.stringify(body) })
}

/** Tells your server that it has another address from now on. It believes only you. */
export async function moveServer(server: string, address: string) {
  const statement = await write(self(), 'address', { server, address, at: Date.now() })
  await request(new URL(address + '/api/address', location.href), {}, { body: JSON.stringify({ statement }) })
  await changeAccount('server-address', { id: server, address })
}

/** A server knows its folders as "<owner>/…". */
function toServer(path: string) {
  return [ownerOf(path), ...path.split('/').slice(1)].join('/')
}

async function sendLocally(operation: string, path: string, query: string, payload?: Payload) {
  try {return await answerLocally(operation, path.split('/').slice(1), new URLSearchParams(query), payload)}
  catch (error) {
    if (error instanceof Error && 'status' in error) {throw new ApiError(Number(error.status), error.message)}
    if (error instanceof DOMException) {throw new ApiError(500, 'The folder on this computer did not allow that: ' + error.message)}
    throw error
  }
}

async function send(operation: string, path: string, payload?: Payload, patience?: number): Promise<Response> {
  const [name, query = ''] = operation.split('?')
  const server = serverOf(path)
  if (server === localPlace) {return sendLocally(name, path, query, payload)}
  const copy = async () => payload ? undefined : answerFromCopy(name, path, new URLSearchParams(query))
  if (silent.has(server)) {
    const answer = await copy()
    if (answer) {return answer}
  }
  try {return await sendToServer(name, path, query, payload, patience ? AbortSignal.timeout(patience) : undefined)}
  catch (error) {
    const answer = isUnreachable(error) ? await copy() : undefined
    if (answer) {return answer}
    throw error
  }
}

async function sendToServer(name: string, path: string, query: string, payload?: Payload, signal?: AbortSignal): Promise<Response> {
  const server = serverOf(path)
  const known = servers.get(server)
  if (!known) {throw new ApiError(404, 'This is no longer here, or it is not shared with you.')}
  const url = new URL(known.address + '/api/' + name, location.href)
  url.search = query
  url.searchParams.set('path', toServer(path))
  const attempt = async () => request(url, { Authorization: 'Bearer ' + await passFor(server) }, payload, signal)
  try {return await attempt()}
  catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) {throw error}
    passes.delete(server)
    return attempt()
  }
}

export async function read<Name extends keyof Answers>(operation: Name, path: string, query = '', patience?: number): Promise<Answers[Name]> {
  return answerOf(await send(operation + '?' + query, path, undefined, patience))
}

export async function change<Name extends keyof Changes>(operation: Name, path: string, body: Changes[Name]['body']): Promise<Changes[Name]['answer']> {
  const text = JSON.stringify('to' in body ? { to: toServer(body.to) } : body)
  // Lets the last edit finish while the tab closes. Browsers allow this for up to 64 KB.
  return answerOf(await send(operation, path, { body: text, keepalive: ['text', 'here'].includes(operation) && text.length < 20_000 }))
}

/** Adds a file to a folder, or attaches it to a chat. */
export async function upload(operation: 'file' | 'chat', path: string, file: File) {
  await send(operation, path, { body: file, type: 'application/octet-stream', name: file.name })
}

/** The text itself, never a copy, which could be older than what someone is typing. */
export async function readText(path: string): Promise<Answers['text']> {
  return serverOf(path) === localPlace ? read('text', path) : answerOf(await sendToServer('text', path, ''))
}

/** Waits until something changed on the server of this item, or for a while. */
export async function readChanges(path: string, since: number | undefined, signal: AbortSignal): Promise<Answers['changes']> {
  return answerOf(await sendToServer('changes', path, since ? 'since=' + since : '', undefined, AbortSignal.any([signal, AbortSignal.timeout(40_000)])))
}

/** Reads from the server itself, never from a copy. Only the owner may use "raw", which includes every kind of file. */
export async function readOriginal(operation: 'raw' | 'file', path: string): Promise<Blob> {
  return (await sendToServer(operation, path, '')).blob()
}

export async function readMessages(path: string, before?: number): Promise<Answers['chat']> {
  return answerOf(await sendToServer('chat', path, before ? 'before=' + before : ''))
}

/** Copies one file from one of your servers to another, exactly as it is. */
export async function copyFile(from: string, to: string) {
  const response = await send('raw', from)
  await send('raw', to, { body: await response.blob(), type: 'application/octet-stream' })
}

type MeetRequest = { action: 'join' } | { action: 'leave'; id: number; ticket: string } | {
  action: 'sync'
  id: number
  ticket: string
  signals: Array<{ to: number; sdp: string }>
  seen: Array<number>
  audio: boolean
  video: boolean
}

export async function meet<Answer>(path: string, body: MeetRequest): Promise<Answer> {
  return answerOf(await send('meet', path, { body: JSON.stringify(body) }))
}

export async function readFile(path: string, type = 'application/octet-stream'): Promise<Blob> {
  const response = await send('file', path)
  return new Blob([await response.arrayBuffer()], { type })
}

export async function download(path: string) {
  saveFile(path.split('/').at(-1) ?? '', await readFile(path))
}

/** Hands a file to the browser, which puts it with the other downloads. */
export function saveFile(name: string, contents: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(contents)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}
