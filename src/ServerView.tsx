import { useId, useState } from 'react'
import { peopleFile, splitName } from '../shared/file-kinds.mjs'
import { ApiError, change, changeAccount, moveServer, ownerOf, read, readAccount, serverOf } from './api'
import type { Node } from './api'
import { connectServer, forgetPlaces, share, shareFromHere, wake } from './connections'
import { useLive } from './hooks'
import { KindIcon } from './icons'
import { hrefOf } from './paths'
import { Name, Notice } from './ui'
import { installer, originOf, SetupView } from './SetupView'
import { flatten, isLocal, open, placeIn, useWorkspace } from './workspace'

/** Every folder that can go through a server: those on it, and those only on this computer. */
function useFolders(server: string) {
  const { root } = useWorkspace()
  return flatten(root).filter(node => node.kind === 'folder' && !node.problem && !node.copy && (serverOf(node.path) === server || isLocal(node)))
    .map(node => ({ node, place: placeIn(root, node.path) }))
}

/** The last row of the list. Takes any folder by its path, and suggests them while you type. */
function AddFolder({ server, label, add }: { server: string; label: string; add: (node: Node) => Promise<void> }) {
  const { me, root, perform } = useWorkspace()
  const [text, setText] = useState('')
  const suggestions = useId()
  const folders = useFolders(server)
  return <form className="add-person add-folder" onSubmit={event => {
    event.preventDefault()
    const wanted = text.trim().replaceAll(/^\/+|\/+$/g, '').toLowerCase()
    void perform(async () => {
      if (!wanted) {throw new ApiError(400, 'The root folder itself cannot be shared. Choose a folder in it.')}
      const found = folders.filter(({ place }) => place.toLowerCase() === wanted)
      const folder = found.find(({ node }) => !isLocal(node)) ?? found[0]
      const elsewhere = flatten(root).some(node => node.kind === 'folder' && ownerOf(node.path) === me && placeIn(root, node.path).toLowerCase() === wanted)
      if (!folder && elsewhere) {throw new ApiError(409, 'That folder is on another server of yours. Add it in the file of that server.')}
      if (!folder) {throw new ApiError(404, 'There is no folder “/' + wanted + '” on this computer or this server.')}
      await add(folder.node)
    }).then(done => {if (done) {setText('')}})
  }}>
    <KindIcon kind="folder" />
    <input aria-label={label} placeholder="Add a folder, like /Work/Robot project" list={suggestions} required value={text} autoComplete="off" spellCheck={false} onChange={event => setText(event.target.value)} />
    <datalist id={suggestions}>{folders.filter(({ node }) => !node.id).map(({ node, place }) => <option key={node.path} value={'/' + place} />)}</datalist>
    <button type="submit" disabled={!text.trim()}>Add</button>
  </form>
}

function Folders({ server }: { server: string }) {
  const { me, root, home, perform } = useWorkspace()
  const { data, error, reload } = useLive(() => read('server', server), 5)
  const [finding, setFinding] = useState<string>()
  if (error) {return <Notice alert>{error}</Notice>}
  if (!data) {return null}
  if (data.invalid) {return <Notice alert>This file has a mistake in it, so nothing is shared. Correct it on the server.</Notice>}
  const update = (action: () => Promise<object | void>) => {void perform(action).then(reload)}
  return <section aria-labelledby="served-title">
    <h2 id="served-title">Folders this server shares</h2>
    <p>Only you can open anything else. If a folder is only on this computer, adding it copies that folder to the server, and nothing else.</p>
    <ul className="settings">
      {data.folders.map(({ id, name, password, missing }) => {
        const path = server + '/' + name
        const place = '/' + (placeIn(root, path) || name)
        return <li key={id}>
          {missing ? <span className="person file"><KindIcon kind="folder" /><Name>{place}</Name><small>No longer on the disk</small></span>
            : <a className="person file" href={hrefOf(path, home)}><KindIcon kind="folder" /><Name>{place}</Name></a>}
          {missing ? <button type="button" className="quiet" onClick={() => setFinding(finding === id ? undefined : id)}>It has a new name…</button> : <>
            <code>{id}</code>
            <a href={hrefOf(path + '/' + peopleFile, home)}>{password ? 'People and password' : 'People'}</a>
          </>}
          <button type="button" className="quiet" aria-label={'Stop sharing ' + place} onClick={() => update(() => change('share', path, { off: true }))}>{missing ? 'Forget it' : 'Stop'}</button>
        </li>
      })}
      {finding && <li><AddFolder server={server} label="Where it is now" add={async node => {
        if (isLocal(node)) {throw new ApiError(400, 'That folder is not on this server.')}
        await change('share', node.path, { id: finding })
        setFinding(undefined)
        await reload()
      }} /></li>}
      <li><AddFolder server={server} label="Folder to share" add={async node => {
        await (isLocal(node) ? shareFromHere(me, node, server) : share(node.path))
        await reload()
      }} /></li>
    </ul>
    <p className="hint">Stopping deletes nothing. A folder keeps its ID and people for when you add it again.</p>
  </section>
}

function Address({ id, address }: { id: string; address: string }) {
  const { perform } = useWorkspace()
  const [text, setText] = useState(address)
  const [state, setState] = useState('')
  const local = address.startsWith('/')
  if (/\.trycloudflare\.com$/.test(address)) {
    return <p>{address.replace('https://', '')}<br />Cloudflare gives this server a free address, and the server tells the app when it changes. To use your own, open “uduzgak server” in the Start menu of that computer.</p>
  }
  if (local) {return <p>It runs on the same computer as the app, so other people can only reach it where they can open this page.</p>}
  return <>
    <form className="add-person" onSubmit={event => {
      event.preventDefault()
      void perform(async () => {
        await moveServer(id, originOf(text))
        wake(id)
        setState('')
      })
    }}>
      <input type="url" aria-label="Address" required value={text} autoComplete="off" spellCheck={false} onChange={event => setText(event.target.value)} />
      <button type="submit" disabled={text === address}>Change</button>
      <button type="button" onClick={() => {
        setState('Checking…')
        void perform(async () => {
          const { reachable } = await readAccount('reachable', { server: id })
          setState(reachable ? 'Others can reach this server.' : 'Nobody outside can reach it yet. It needs an address that starts with https://, and a router or firewall that lets port 443 through.')
        }).then(done => {if (!done) {setState('')}})
      }}>Check from outside</button>
    </form>
    {state && <p role="status">{state}</p>}
  </>
}

/** For an owner with a new key, and for a server that lost its settings. */
function Reconnect({ address, name }: { address: string; name: string }) {
  const { perform, notify } = useWorkspace()
  return <section aria-labelledby="again-title">
    <h2 id="again-title">Connect it again</h2>
    <p>This server does not know your key. That is normal if you created your account anew. Start the server again and enter the key it shows, and everything on it is yours as before.</p>
    <form className="add-person" onSubmit={event => {
      event.preventDefault()
      const key = String(new FormData(event.currentTarget).get('key'))
      void perform(() => connectServer({ name, address, key })).then(done => {if (done) {notify('Connected it again.')}})
    }}>
      <input name="key" aria-label="Key of the server" placeholder="Key of the server" required autoCapitalize="characters" autoComplete="off" spellCheck={false} />
      <button type="submit" className="primary">Connect</button>
    </form>
  </section>
}

export function ServerView({ node }: { node: Node }) {
  const { servers, target, setTarget, home, folder, perform, notify } = useWorkspace()
  const [removing, setRemoving] = useState(false)
  const id = serverOf(node.path)
  const address = servers.find(server => server.id === id)?.address ?? ''
  const offline = node.problem === 'offline'
  const answers = !node.problem
  if (isLocal(node)) {return <SetupView hash="" file={node} />}
  return <div className="people">
    {offline && <Notice alert>This server does not answer, so {folder.state === 'ready' ? 'you see the copies on this computer and cannot change them.' : 'its files and folders are not here right now.'} Check that it is running and that the address below is right.</Notice>}
    {node.problem === 'outdated' && <Notice>This server needs an update to work with the app. On Windows it updates itself, or <a href={installer} download>download it again</a> and open it. With Docker, in its folder <strong>file-server</strong>, run <code>git pull</code> and <code>docker compose up -d --build</code>. Your files stay as they are.</Notice>}
    {node.problem === 'key' && <Reconnect address={address} name={splitName(node.name).stem} />}
    {answers && <Folders server={id} />}
    {servers.length > 1 && answers && <section aria-labelledby="new-title">
      <h2 id="new-title">New items</h2>
      <label className="check"><input type="checkbox" checked={target === id} disabled={target === id} onChange={() => setTarget(id)} />Keep what I create in the root folder on this server</label>
    </section>}
    <section aria-labelledby="address-title">
      <h2 id="address-title">Address</h2>
      <Address key={address} id={id} address={address} />
      <p className="hint">Folder IDs keep working when the address changes. Back up the server yourself.</p>
    </section>
    <section aria-labelledby="remove-title">
      <h2 id="remove-title">Disconnect</h2>
      {removing ? <>
        <p>All its files leave your root folder and nobody can open its shared folders. Their IDs stop working for good. The files stay on the server.</p>
        <div className="toolbar">
          <button type="button" className="danger" onClick={() => {void perform(async () => {
            await changeAccount('server-remove', { id })
            forgetPlaces()
            open('', home)
          }).then(done => {if (done) {notify('Disconnected the server.')}})}}>Disconnect this server</button>
          <button type="button" onClick={() => setRemoving(false)}>Keep it</button>
        </div>
      </> : <button type="button" onClick={() => setRemoving(true)}>Disconnect this server…</button>}
    </section>
  </div>
}
