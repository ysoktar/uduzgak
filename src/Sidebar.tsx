import { useEffect, useRef, useState } from 'react'
import { ownerOf } from './api'
import type { Node } from './api'
import { problemNames } from './ClosedFolder'
import { useStored } from './hooks'
import { Icon, KindIcon } from './icons'
import { InvitationLink } from './Invitations'
import { dragSource, dropTarget, ItemMenu, mayRename, NewItem, RenameField, useCreate } from './items'
import { chooseFolder } from './local'
import { hrefOf } from './paths'
import { Name } from './ui'
import { flatten, isConnected, trailTo, useWorkspace } from './workspace'

/** Who shares a folder with you, how many people you share it with, or that an item is kept private. */
function ShareStatus({ node, from }: { node: Node; from?: string }) {
  if (node.problem) {return <span className="tree-shared"><span>{problemNames[node.problem]}</span></span>}
  if (from) {
    const label = 'Shared by ' + from + (node.access === 'view' ? ', view only' : '')
    return <span className="tree-shared" role="img" aria-label={label} title={label}><Icon name="people" /><span>{from}</span></span>
  }
  if (node.sharedWith) {
    const label = 'Shared with ' + (node.sharedWith === 1 ? '1 person' : node.sharedWith + ' people')
    return <span className="tree-shared" role="img" aria-label={label} title={label}><Icon name="people" /><span>{node.sharedWith}</span></span>
  }
  if (node.limit !== 'none') {return null}
  return <span className="tree-shared" role="img" aria-label="Private" title="Private: only you can open it"><Icon name="lock" /></span>
}

const folderStates = { unsupported: '', none: '', locked: 'Locked', missing: 'Not found', ready: '' }

function Entry({ node, path, closed, toggle }: { node: Node; path: string; closed: Set<string>; toggle: (path: string) => void }) {
  const workspace = useWorkspace()
  const { choose, field } = useCreate(node)
  const [renaming, setRenaming] = useState(false)
  const folder = node.kind === 'folder'
  const children = node.children ?? []
  const expanded = folder && !closed.has(node.path)
  const from = isConnected(node, workspace) ? ownerOf(node.path) : undefined
  return <li>
    <div className="tree-row" data-item {...(renaming ? {} : dragSource(node))} {...(folder ? dropTarget(node, workspace) : {})}>
      {children.length > 0 ? <button type="button" className="quiet twist" aria-expanded={expanded} aria-label={'Contents of ' + node.name}
        onClick={() => toggle(node.path)}><Icon name="chevron" /></button> : <span className="twist" />}
      {renaming ? <span className="naming"><KindIcon kind={node.kind} /><RenameField node={node} close={() => setRenaming(false)} /></span>
        : <a onDoubleClick={() => {if (mayRename(node, workspace)) {setRenaming(true)}}} href={hrefOf(node.path, workspace.home)} aria-current={node.path === path ? 'page' : undefined} title={node.name}>
        <KindIcon kind={node.kind} /><Name>{node.name}</Name>
        <ShareStatus node={node} from={from} />
      </a>}
      {!renaming && <span className="tree-actions">
        {folder && node.access === 'edit' && <NewItem folder={node} compact choose={kind => {
          if (!expanded) {toggle(node.path)}
          choose(kind)
        }} />}
        <ItemMenu node={node} rename={() => setRenaming(true)} />
      </span>}
    </div>
    {expanded && (children.length > 0 || field) && <ul>{field && <li className="tree-new">{field}</li>}{children.map(child =>
      <Entry key={child.path} node={child} path={path} closed={closed} toggle={toggle} />)}</ul>}
  </li>
}

function Results({ query }: { query: string }) {
  const workspace = useWorkspace()
  const { root, home } = workspace
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = flatten(root).filter(node => words.every(word => node.name.toLowerCase().includes(word)))
  if (!found.length) {return <p className="tree-empty" role="status">No names match “{query}”.</p>}
  return <ul className="tree">{found.slice(0, 50).map(node => <li key={node.path}>
    <div className="tree-row"><a href={hrefOf(node.path, home)} onDoubleClick={() => {if (mayRename(node, workspace)) {workspace.rename(node.path)}}}>
      <KindIcon kind={node.kind} /><Name>{node.name}</Name><small>{trailTo(root, node.path).slice(1, -1).map(({ name }) => name).join('/')}</small>
    </a></div>
  </li>)}</ul>
}

export function Sidebar({ name, path, open, close, signOut }: { name: string; path: string; open: boolean; close: () => void; signOut: () => void }) {
  const workspace = useWorkspace()
  const { root, me } = workspace
  const { choose, field } = useCreate(root)
  const [query, setQuery] = useState('')
  const [stored, setStored] = useStored('uduzgak.closed.' + me)
  const closed = new Set(stored.split('\n'))
  const search = useRef<HTMLInputElement>(null)
  const sidebar = useRef<HTMLElement>(null)

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key === 'k' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        search.current?.focus()
        search.current?.select()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  useEffect(() => {
    if (open) {sidebar.current?.querySelector('a')?.focus()}
  }, [open])

  function toggle(target: string) {
    if (!closed.delete(target)) {closed.add(target)}
    setStored([...closed].join('\n'))
  }

  return <>
    {open && <button type="button" className="shade" aria-label="Close files" onClick={close} />}
    <aside className="sidebar" data-open={open} ref={sidebar} onKeyDown={event => {if (event.key === 'Escape') {close()}}}>
      <a className="brand" href="#/"><span className="slash">/</span>uduzgak</a>
      <label className="search">
        <Icon name="search" />
        <input type="search" ref={search} value={query} placeholder="Find a file" aria-label="Find a file" aria-keyshortcuts="Control+K Meta+K"
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {if (event.key === 'Escape') {setQuery('')}}} />
      </label>
      <a className="side-link" href="#tasks" aria-current={location.hash === '#tasks' ? 'page' : undefined}><Icon name="list" /><span>My tasks</span></a>
      <InvitationLink />
      <nav aria-label="Files">
        {query.trim() ? <Results query={query.trim()} /> : <ul className="tree">
          <li>
            <div className="tree-row root-row" {...dropTarget(root, workspace)}>
              <a href="#/" aria-current={path === '' ? 'page' : undefined} aria-label="Root folder"><span className="slash">/</span></a>
              <NewItem folder={root} compact choose={choose} />
            </div>
            <ul>{field && <li className="tree-new">{field}</li>}{root.children?.map(child => <Entry key={child.path} node={child} path={path} closed={closed} toggle={toggle} />)}</ul>
          </li>
        </ul>}
      </nav>
      {workspace.folder.state === 'none' ? <button type="button" className="side-link primary" onClick={() => {void workspace.perform(() => chooseFolder(me))}}><Icon name="folder" /><span>Choose your folder</span></button>
        : <a className="side-link" href="#computer" aria-current={location.hash === '#computer' ? 'page' : undefined}><Icon name="server" /><span>This computer</span><small>{folderStates[workspace.folder.state]}</small></a>}
      <footer><a href="#account" title={'Account of ' + me} aria-current={location.hash === '#account' ? 'page' : undefined}>{name || me}</a><button type="button" className="quiet" onClick={signOut}>Sign out</button></footer>
    </aside>
  </>
}
