import { createContext, use } from 'react'
import { ApiError, ownerOf } from './api'
import type { Node, Place } from './api'
import type { Described } from './folder'
import { localPlace } from './local'
import type { Invitation } from './connections'
import type { LocalFolder } from './local'
import { hrefOf } from './paths'

export interface Workspace {
  me: string
  /** This computer can keep files without a separate server. */
  embed: boolean
  /** What is on all your servers, and the folders of others you connected to. */
  root: Node
  servers: Array<Place>
  /** Your folder on this computer. */
  folder: LocalFolder
  /** Folders that others shared with you, and that you have not answered yet. */
  invitations: Array<Invitation>
  /** Your first server, which addresses leave out. Empty when you have none. */
  home: string
  /** The server that keeps new items of the root folder. */
  target: string
  setTarget: (server: string) => void
  refresh: () => Promise<void>
  /** Runs a change, refreshes the tree and shows a message if it fails. */
  perform: <Result>(change: () => Promise<Result>) => Promise<boolean>
  /** Turns the name in the path at the top into a field, once this item is open. */
  rename: (path: string) => void
  notify: (text: string, undo?: () => Promise<object>) => void
}

export const WorkspaceContext = createContext<Workspace | null>(null)

export function useWorkspace() {
  const workspace = use(WorkspaceContext)
  if (!workspace) {throw new Error('Missing workspace')}
  return workspace
}

export function open(path: string, home: string) {
  location.hash = hrefOf(path, home)
}

/** A folder of someone else in your root folder. */
export function isConnected(node: Node, { me, root }: Workspace) {
  return node.kind === 'folder' && Boolean(root.children?.includes(node)) && (node.problem !== undefined || ownerOf(node.path) !== me)
}

/** An item that only this computer has, because no server serves it. */
export function isLocal(node: Node) {
  return node.path.startsWith(localPlace + '/')
}

/** Where a folder really is. The root folder spans all your servers, so new items need one of them. */
export function placeOf(folder: Node, { target }: Workspace) {
  const place = folder.path || target
  if (!place) {throw new ApiError(400, 'Choose a folder for your files first. “This computer” at the bottom left does that.')}
  return place
}

function rank(node: Node) {
  if (node.kind === 'folder') {return 0}
  return ['people', 'server', 'folders'].includes(node.kind) ? 2 : 1
}

function compare(a: Node, b: Node) {
  return rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true })
}

/** Adds paths, which the server leaves out, and puts folders first. */
export function arrange(children: Array<Described & { path?: string }>, parent: string): Array<Node> {
  return children.map((node): Node => {
    const path = node.path ?? parent + '/' + node.name
    return { ...node, path, children: node.children && arrange(node.children, path) }
  }).sort(compare)
}

/**
 * The folders from "/" down to this item, then the item. Empty when it is not here.
 * A shared folder can be inside one that is only on this computer, so the path alone does not tell.
 */
export function trailTo(root: Node, path: string): Array<Node> {
  if (root.path === path) {return [root]}
  for (const child of root.children ?? []) {
    const trail = trailTo(child, path)
    if (trail.length) {return [root, ...trail]}
  }
  return []
}

export function findNode(root: Node, path: string) {
  return trailTo(root, path).at(-1)
}

/** Where an item is for the person, like "Work/Robot project". */
export function placeIn(root: Node, path: string) {
  return trailTo(root, path).slice(1).map(({ name }) => name).join('/')
}

export function flatten(node: Node): Array<Node> {
  return (node.children ?? []).flatMap(child => [child, ...flatten(child)])
}
