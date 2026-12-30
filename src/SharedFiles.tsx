import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { download, fileSize } from './file-store'
import { explain, parsePost, request, upload } from './team-api'
import type { Post, Session } from './team-api'
import { WorkspaceIcon } from './WorkspaceIcon'

type Entry = Post & { filename: string }
interface Item { id: number; kind: 'list' | 'note' | 'doc'; name: string }
type Directory = { defaultTasks?: boolean; files: Array<Entry>; items: Array<Item>; chats: Array<string>; error?: string }

function isItem(value: unknown): value is Item {
  return !!value && typeof value === 'object' && 'id' in value && Number.isSafeInteger(value.id) &&
    'name' in value && typeof value.name === 'string' && 'kind' in value &&
    (value.kind === 'list' || value.kind === 'note' || value.kind === 'doc')
}

async function readDirectory(session: Session): Promise<Directory> {
  const row: unknown = await (await request(session, 'directory')).json()
  if (!row || typeof row !== 'object' || !('files' in row) || !Array.isArray(row.files) ||
      !('chats' in row) || !Array.isArray(row.chats) || !row.chats.every(name => typeof name === 'string') ||
      !('items' in row) || !Array.isArray(row.items) || !row.items.every(isItem)) {throw new Error('Invalid folder contents.')}
  return { defaultTasks: 'defaultTasks' in row && row.defaultTasks === true, files: row.files.map(parsePost).filter((item): item is Entry => Boolean(item.filename)), items: row.items, chats: row.chats }
}

// One metadata request per expanded folder, shared by the sidebar and main view.
function directory(session: Session) {
  let data: Directory | undefined
  const listeners = new Set<() => void>()
  let timer: number
  let revision = 0
  async function refresh() {
    const current = ++revision
    window.clearTimeout(timer)
    if (!listeners.size) {return}
    try {
      const result = await readDirectory(session)
      if (current !== revision) {return}
      data = result
    } catch (error) {
      if (current !== revision) {return}
      data = { files: [], items: [], chats: [], error: explain(error) }
    }
    for (const listener of listeners) {listener()}
    timer = window.setTimeout(refresh, 15_000)
  }
  function subscribe(listener: () => void) {
    listeners.add(listener)
    if (listeners.size === 1) {void refresh()}
    return () => {
      listeners.delete(listener)
      if (!listeners.size) {revision++; window.clearTimeout(timer)}
    }
  }
  return { subscribe, refresh, snapshot: () => data }
}

const directories = new WeakMap<Session, ReturnType<typeof directory>>()

export function useSharedFiles(session: Session) {
  let store = directories.get(session)
  if (!store) {
    store = directory(session)
    directories.set(session, store)
  }
  return useSyncExternalStore(store.subscribe, store.snapshot)
}

export function refreshFiles(session: Session) {
  void directories.get(session)?.refresh()
}

export function UploadFiles({ session }: { session: Session }) {
  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(files: Array<File>) {
    setError('')
    setBusy(true)
    try {
      for (const file of files) {await upload(session, 'files', file)}
    } catch (error_) {setError(explain(error_))}
    finally {setBusy(false); refreshFiles(session)}
  }
  return <>
    <input hidden type="file" ref={picker} multiple aria-label={'Upload to ' + session.name}
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? [])
        if (files.length) {void save(files)}
        event.currentTarget.value = ''
      }} />
    <button className="primary" type="button" disabled={busy} onClick={() => picker.current?.click()}>
      <WorkspaceIcon name="upload" />{busy ? 'Uploading…' : 'Upload'}
    </button>
    {error && <span role="alert">{error}</span>}
  </>
}

export function SharedFileLinks({ session, active, expanded }: { session: Session; active: string; expanded?: boolean }) {
  const data = useSharedFiles(session)
  if (!data) {return null}
  if (data.error) {return <small role="status">{data.error}</small>}
  const base = 'workspace-team/' + session.id + '/'
  const byChannel = new Map<string, Array<Entry>>()
  for (const file of data.files) {
    if (!file.channel) {continue}
    const group = byChannel.get(file.channel) ?? []
    group.push(file)
    byChannel.set(file.channel, group)
  }
  function fileLink(file: Entry) {
    const path = base + 'file/' + file.id
    return <div className="item-row" key={file.id}>
      <a className="shared-entry" href={'#' + path} aria-current={active === path ? 'page' : undefined}
        title={file.filename + ' · ' + fileSize(file.size) + ' · ' + file.author}>
        <WorkspaceIcon name="clip" /><span>{file.filename}</span>
        <small aria-hidden="true">{fileSize(file.size)}</small>
      </a>
    </div>
  }
  function link(path: string, name: string, icon: 'chat' | 'list' | 'people' | 'page' | 'pencil') {
    return <div className="item-row" key={path}>
      <a href={'#' + base + path} aria-current={active === base + path ? 'page' : undefined}>
        <WorkspaceIcon name={icon} /><span>{name}</span>
      </a>
    </div>
  }
  return <>
    {link('people', 'People', 'people')}
    {data.defaultTasks && link('tasks', 'Tasks', 'list')}
    {data.items.map(item => link((item.kind === 'list' ? 'tasks/' : 'page/') + item.id, item.name,
      item.kind === 'doc' ? 'page' : item.kind === 'note' ? 'pencil' : 'list'))}
    {data.chats.map(channel => {
      const files = byChannel.get(channel)
      const chat = link('chat/' + channel, channel === 'general' && !session.owner ? 'Chat' : '#' + channel, 'chat')
      if (!files) {return chat}
      return <div className="tree-node chat-branch" key={channel}>
        {chat}
        <details open={expanded || files.some(file => active === base + 'file/' + file.id) || undefined}>
          <summary aria-label={'Attachments in #' + channel}><WorkspaceIcon name="chevron" /></summary>
          <div className="page-tree">{files.map(fileLink)}</div>
        </details>
      </div>
    })}
    {data.files.filter(file => !file.channel).map(fileLink)}
  </>
}

function FileContent({ session, entry }: { session: Session; entry: Entry }) {
  const [text, setText] = useState<string>()
  const [image, setImage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { id, filename } = entry
  useEffect(() => {
    let live = true
    let url = ''
    async function preview() {
      const imageType = /\.(png|jpe?g|gif|webp|avif|bmp)$/i.exec(filename)?.[1].toLowerCase()
      if (!imageType && !/\.(txt|md|csv|json|log)$/i.test(filename)) {return}
      const blob = await (await request(session, 'files/' + id)).blob()
      if (!live) {return}
      if (imageType) {
        url = URL.createObjectURL(blob.slice(0, blob.size, 'image/' + (imageType === 'jpg' ? 'jpeg' : imageType)))
        setImage(url)
      } else {
        const part = await blob.slice(0, 65_536).text()
        if (live) {setText(part + (blob.size > 65_536 ? '…' : ''))}
      }
    }
    void preview().catch((error_: unknown) => {if (live) {setError(explain(error_))}})
    return () => {live = false; if (url) {URL.revokeObjectURL(url)}}
  }, [session, id, filename])
  async function save() {
    setBusy(true)
    try {download(await (await request(session, 'files/' + id)).blob(), filename)}
    catch (error_) {setError(explain(error_))} finally {setBusy(false)}
  }
  return <article className="hub-box shared-preview">
    <header className="hub-row">
      <div className="grow"><h3>{filename}</h3>
        <small>{fileSize(entry.size)} · {entry.author} · {new Date(entry.created).toLocaleString()}</small>
      </div>
      <button className="primary" type="button" disabled={busy} onClick={() => void save()}>
        <WorkspaceIcon name="download" />Download</button>
    </header>
    {image && <img src={image} alt={filename} />}
    {text !== undefined && <pre>{text}</pre>}
    {error && <p role="alert">{error}</p>}
  </article>
}

export function SharedFile({ session, id }: { session: Session; id: string }) {
  const data = useSharedFiles(session)
  if (!data) {return <p role="status">Opening file…</p>}
  const entry = data.files.find(item => String(item.id) === id)
  if (!entry) {return <p role="alert">{data.error ?? 'This file is unavailable.'}</p>}
  return <>
    {entry.channel && <a href={'#workspace-team/' + session.id + '/chat/' + entry.channel}>Chat / #{entry.channel}</a>}
    <FileContent key={entry.id} session={session} entry={entry} />
  </>
}
