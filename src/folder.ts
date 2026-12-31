import { messagesFile } from '../shared/chat-log.mjs'
import { kindOf } from '../shared/file-kinds.mjs'
import { reject } from '../shared/rules.mjs'
import type { Node } from './api'

/** Ordinary files in a folder that the browser may use. Paths are lists of names inside that folder. */
export type Folder = FileSystemDirectoryHandle

const gone = 'This is no longer here.'

type Handle = FileSystemDirectoryHandle | FileSystemFileHandle

function isFolder(handle: Handle): handle is FileSystemDirectoryHandle {
  return handle.kind === 'directory'
}

function isMissing(error: unknown) {
  return error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')
}

async function find<Found>(open: () => Promise<Found>): Promise<Found | undefined> {
  try {return await open()}
  catch (error) {
    if (isMissing(error)) {return undefined}
    throw error
  }
}

export async function folderAt(root: Folder, path: Array<string>, create = false): Promise<Folder> {
  let folder = root
  for (const name of path) {
    const parent = folder
    folder = await find(() => parent.getDirectoryHandle(name, { create })) ?? reject(404, gone)
  }
  return folder
}

/** Names that start with a dot are ours, and Chrome writes to ".crswap" files first. */
async function entries(folder: Folder, atRoot: boolean) {
  const found: Array<{ name: string; kind: Node['kind']; handle: Handle }> = []
  for await (const handle of folder.values()) {
    const { name } = handle
    if (name.startsWith('.') || name.endsWith('.crswap')) {continue}
    const kind = kindOf(name)
    if (isFolder(handle)) {found.push({ name, kind: kind === 'chat' ? kind : 'folder', handle })}
    // The server file only means something in the root folder, and lists of folders belong to the app.
    else {found.push({ name, kind: kind === 'chat' || kind === 'folders' || (kind === 'server' && !atRoot) ? 'file' : kind, handle })}
  }
  return found
}

export async function list(root: Folder, path: Array<string>) {
  return entries(await folderAt(root, path), !path.length)
}

export type Described = Omit<Node, 'path' | 'children'> & { children?: Array<Described> }

/** Everything in a folder but the hidden places, the way a server describes its own. The app adds the paths. */
export async function describe(folder: Folder, hidden: Array<string> = [], at: Array<string> = []): Promise<Array<Described>> {
  const nodes = await Promise.all((await entries(folder, !at.length)).filter(({ name }) => !hidden.includes([...at, name].join('/'))).map(async ({ name, kind, handle }) => {
    const node = { name, kind, access: 'edit' as const, modified: 0 }
    if (isFolder(handle) && kind === 'folder') {
      return { ...node, children: await describe(handle, hidden, [...at, name]) }
    }
    const file = await find(async () => (isFolder(handle) ? await handle.getFileHandle(messagesFile) : handle).getFile())
    // It may have been deleted a moment ago.
    if (!file) {return kind === 'chat' ? node : undefined}
    return { ...node, modified: file.lastModified, size: kind === 'chat' ? undefined : file.size }
  }))
  return nodes.filter(node => node !== undefined)
}

export async function kindAt(root: Folder, path: Array<string>): Promise<Node['kind'] | undefined> {
  if (!path.length) {return 'folder'}
  try {return (await list(root, path.slice(0, -1))).find(({ name }) => name === path.at(-1))?.kind}
  catch (error) {
    if (error instanceof Error && 'status' in error) {return undefined}
    throw error
  }
}

/** Windows and macOS treat "Plan.md" and "plan.md" as one file. */
async function isTaken(root: Folder, path: Array<string>) {
  const folder = await folderAt(root, path.slice(0, -1))
  for await (const name of folder.keys()) {
    if (name.toLowerCase() === path.at(-1)?.toLowerCase()) {return true}
  }
  return false
}

export async function checkFree(root: Folder, path: Array<string>) {
  if (await isTaken(root, path)) {reject(409, '“' + path.at(-1) + '” already exists here.')}
}

export async function readAt(root: Folder, path: Array<string>): Promise<File> {
  const folder = await folderAt(root, path.slice(0, -1))
  return await find(async () => (await folder.getFileHandle(path.at(-1) ?? '')).getFile()) ?? reject(404, gone)
}

/** The browser replaces the file in one step when the writer closes, so a crash cannot leave half of it. */
async function writeIn(folder: Folder, name: string, data: BodyInit) {
  const handle = await folder.getFileHandle(name, { create: true })
  const writer = await handle.createWritable()
  try {await writer.write(await new Response(data).blob())}
  catch (error) {
    await writer.abort()
    throw error
  }
  await writer.close()
}

export async function writeAt(root: Folder, path: Array<string>, data: BodyInit) {
  await writeIn(await folderAt(root, path.slice(0, -1), true), path.at(-1) ?? '', data)
}

async function copyInto(handle: Handle, folder: Folder, name: string) {
  if (!isFolder(handle)) {
    await writeIn(folder, name, await handle.getFile())
    return
  }
  const copy = await folder.getDirectoryHandle(name, { create: true })
  for await (const child of handle.values()) {await copyInto(child, copy, child.name)}
}

/** Browsers cannot rename folders, so this copies everything first and only then removes the original. */
export async function moveAt(root: Folder, from: Array<string>, to: Array<string>) {
  const parent = await folderAt(root, from.slice(0, -1))
  const name = from.at(-1) ?? ''
  // On Windows a new spelling is the same file, which copying onto itself would empty.
  if (from.join('/').toLowerCase() === to.join('/').toLowerCase()) {
    const between = [...from.slice(0, -1), '.' + crypto.randomUUID()]
    await moveAt(root, from, between)
    try {await moveAt(root, between, to)}
    catch (error) {
      await moveAt(root, between, from)
      throw error
    }
    return
  }
  await checkFree(root, to)
  const handle = await find<Handle>(() => parent.getFileHandle(name)) ?? await folderAt(root, from)
  const target = await folderAt(root, to.slice(0, -1))
  try {await copyInto(handle, target, to.at(-1) ?? '')}
  catch (error) {
    await target.removeEntry(to.at(-1) ?? '', { recursive: true }).catch(() => undefined)
    throw error
  }
  await parent.removeEntry(name, { recursive: true })
}

export async function removeAt(root: Folder, path: Array<string>) {
  const parent = await folderAt(root, path.slice(0, -1))
  await parent.removeEntry(path.at(-1) ?? '')
}

/** Removes a folder unless something is in it, and then the ones around it. */
export async function removeEmpty(root: Folder, path: Array<string>) {
  for (let depth = path.length; depth > 0; depth--) {
    try {await removeAt(root, path.slice(0, depth))}
    catch {return}
  }
}
