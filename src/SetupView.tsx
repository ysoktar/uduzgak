import { useState } from 'react'
import { change, changeAccount, setServer } from './api'
import type { Node, Place } from './api'
import { forgetPlaces, prepareServer, saveServerFile, wake } from './connections'
import { portableName, splitName } from '../shared/file-kinds.mjs'
import { Icon } from './icons'
import { isLocal, open, useWorkspace } from './workspace'

/** Connects the server that printed this link to the account. */
function Claim({ code, address }: { code: string; address: string }) {
  const { me, root, perform, notify } = useWorkspace()
  const file = root.children?.find(node => node.kind === 'server' && isLocal(node))
  const [busy, setBusy] = useState(false)
  async function connect(name: string) {
    setBusy(true)
    const done = await perform(async () => {
      const { id } = await changeAccount('server-add', { address })
      try {
        setServer(id, address, me)
        await change('claim', id, { code, name })
        // The server has its own from now on.
        if (file) {await change('delete', file.path, {})}
      } catch (error) {
        await changeAccount('server-remove', { id })
        throw error
      }
      wake(id)
      location.hash = '#/'
    })
    setBusy(false)
    if (done) {notify('Your server is ready. Its file in the root folder has the settings.')}
  }
  return <section aria-labelledby="claim-title">
    <h2 id="claim-title">Connect this server to {me}</h2>
    <p>The server at <strong>{address}</strong> will keep the folders you share through it. Only continue if you started it yourself: whoever runs a server can read what is on it.</p>
    <form className="add-person" onSubmit={event => {
      event.preventDefault()
      void connect(String(new FormData(event.currentTarget).get('name')))
    }}>
      <input name="name" aria-label="Name of the server" defaultValue={file ? splitName(file.name).stem : 'My files'} required maxLength={40} autoComplete="off" />
      <button type="submit" className="primary" disabled={busy}>Connect</button>
    </form>
  </section>
}

function Embed() {
  const { perform, notify } = useWorkspace()
  return <section aria-labelledby="embed-title">
    <h2 id="embed-title">On this computer</h2>
    <p>The app runs here, so it can keep your files here too. Good for trying things out.</p>
    <form className="add-person" onSubmit={event => {
      event.preventDefault()
      const name = String(new FormData(event.currentTarget).get('name'))
      void perform(async () => {
        await changeAccount('server-add', { local: true, name })
        forgetPlaces()
        location.hash = '#/'
      }).then(done => {if (done) {notify('Your files are kept on this computer.')}})
    }}>
      <input name="name" aria-label="Name of the server" defaultValue="My files" required maxLength={40} autoComplete="off" />
      <button type="submit" className="primary">Keep files here</button>
    </form>
  </section>
}

/** Where to get the program. Both ways of setting up need it. */
function Repository() {
  return <a href="https://github.com/ysoktar/uduzgak" target="_blank" rel="noreferrer">the uduzgak repository</a>
}

/** Makes the .server file that tells a server who it belongs to. */
function MakeFile() {
  const { me, root, home, perform } = useWorkspace()
  const file = root.children?.find(node => node.kind === 'server' && isLocal(node))
  const [busy, setBusy] = useState(false)
  return <section aria-labelledby="file-title">
    <h2 id="file-title">With a file</h2>
    <p>Give the server a name and the address others will reach it at. You get a file to put next to the server, and it connects by itself when it starts.</p>
    <form className="account-form" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const name = splitName(portableName(String(data.get('name')), '.server')).stem
      const typed = String(data.get('address')).trim()
      setBusy(true)
      void perform(async () => {
        const address = /^https?:\/\//i.test(typed) ? typed : 'https://' + typed
        const id = await prepareServer(name, address)
        saveServerFile(me, name + '.server', { id, address: new URL(address).origin })
        // The one in the root folder now stands for the real server.
        if (file) {await change('delete', file.path, {})}
        open(id + '/' + name + '.server', home || id)
      }).then(() => setBusy(false))
    }}>
      <label>Name<input name="name" defaultValue={file ? splitName(file.name).stem : 'My files'} required maxLength={40} autoComplete="off" /></label>
      <label>Address<input name="address" required placeholder="files.example.com" autoCapitalize="none" autoComplete="off" spellCheck={false} />
        <small>Your own domain. The README explains how to point it at a computer at home.</small></label>
      <div className="toolbar"><button type="submit" className="primary" disabled={busy}>Make the file</button></div>
    </form>
  </section>
}

/** The page of a server whose file was made, until it answers for the first time. */
export function WaitingServer({ node, server }: { node: Node; server: Place }) {
  const { me, home, perform, notify } = useWorkspace()
  return <div className="people">
    <p role="status">Waiting for this server at <strong>{server.address}</strong>. This page changes by itself when it answers.</p>
    <section aria-labelledby="steps-title">
      <h2 id="steps-title">Start it with this file</h2>
      <ol className="steps">
        <li>Get a copy of <Repository /> onto the computer that will be the server.</li>
        <li>Put <strong>{node.name}</strong> into its folder <strong>file-server/setup</strong>.
          <div className="toolbar"><button type="button" className="primary" onClick={() => saveServerFile(me, node.name, server)}><Icon name="download" />Download {node.name}</button></div></li>
        <li>In <strong>file-server</strong>, copy <code>example.env</code> to <code>.env</code>, and choose there how others reach the server.</li>
        <li>Start it in the same folder:<pre className="plain">docker compose up -d --build</pre></li>
      </ol>
      <p>Without Docker, put the file into the folder of the repository, and run this there:</p>
      <pre className="plain">{'npm run server -- "' + node.name + '"'}</pre>
    </section>
    <section aria-labelledby="cancel-title">
      <h2 id="cancel-title">Changed your mind?</h2>
      <button type="button" onClick={() => {void perform(async () => {
        await changeAccount('server-remove', { id: server.id })
        forgetPlaces()
        open('', home)
      }).then(done => {if (done) {notify('Removed the server. Its file no longer works.')}})}}>Remove this server</button>
    </section>
  </div>
}

export function SetupView({ hash }: { hash: string }) {
  const { embed, folder } = useWorkspace()
  const link = new URLSearchParams(hash.slice(1))
  const code = link.get('setup')
  const address = link.get('address')
  if (code && address) {return <div className="people"><Claim code={code} address={address} /></div>}
  return <div className="people">
    <p>{folder.state === 'ready' ? 'You can work without a server. With one, others can open the folders you choose, and so can your other devices. It gets a copy of those folders and nothing else. It can be a computer you rent, or one at home that stays on.'
      : 'A server keeps your files and lets others open the folders you share. It can be a computer you rent, or one at home that stays on.'}</p>
    {embed && <Embed />}
    <MakeFile />
    <section aria-labelledby="link-title">
      <h2 id="link-title">With a link</h2>
      <p>Start the server first, and open the link it prints. In the folder <strong>file-server</strong> of <Repository />, copy <code>example.env</code> to <code>.env</code> and fill in the copy, with:</p>
      <pre className="plain">{'WEBSITE=' + location.origin + '\nDOMAIN=files.example.com'}</pre>
      <pre className="plain">{'docker compose up -d --build\ndocker compose logs files'}</pre>
      <p>To try it on this computer only, Node.js is enough:</p>
      <pre className="plain">{'UDUZGAK_APP=' + location.origin + ' npm run server'}</pre>
    </section>
  </div>
}
