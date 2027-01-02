import { useEffect, useState } from 'react'
import { change, changeAccount } from './api'
import type { Node } from './api'
import { connectServer, forgetPlaces } from './connections'
import { portableName, splitName } from '../shared/file-kinds.mjs'
import { messageOf } from './hooks'
import { readAddress, writeAddress } from './local'
import { Notice } from './ui'
import { isLocal, open, useWorkspace } from './workspace'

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

/** People paste "files.example.com" as often as the whole address. */
function originOf(text: string) {
  const typed = text.trim()
  try {return new URL(/^https?:\/\//i.test(typed) ? typed : 'https://' + typed).origin}
  catch {return typed}
}

/** What the .server file needs. The address stays in the file, the key only goes to the server. */
function Connect({ file, stored, link }: { file?: Node; stored: string; link: URLSearchParams }) {
  const { me, home, perform, notify } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const invited = Boolean(link.get('setup'))
  async function connect(data: FormData) {
    const name = file ? splitName(file.name).stem : splitName(portableName(String(data.get('name')), '.server')).stem
    const address = originOf(String(data.get('address')))
    setBusy(true)
    setProblem(undefined)
    try {
      const id = await connectServer(me, { name, address, key: String(data.get('key')) })
      // The server has its own from now on.
      await perform(async () => {if (file) {await change('delete', file.path, {})}})
      open(id + '/' + name + '.server', home || id)
      notify('Connected. Now choose the folders it shares.')
    } catch (error) {
      setProblem(messageOf(error))
      setBusy(false)
    }
  }
  return <section aria-labelledby="connect-title">
    <h2 id="connect-title">{invited ? 'Connect this server to ' + me : 'Connect it'}</h2>
    {invited && <p>It will keep the folders you share through it. Only continue if you started it yourself, because whoever runs a server can open every file on it.</p>}
    <form className="account-form" onSubmit={event => {
      event.preventDefault()
      void connect(new FormData(event.currentTarget))
    }}>
      {!file && <label>Name<input name="name" defaultValue="My server" required maxLength={40} autoComplete="off" /></label>}
      <label>Address<input name="address" defaultValue={link.get('address') ?? stored} placeholder="files.example.com" required autoCapitalize="none" autoComplete="off" spellCheck={false}
        onBlur={event => {if (file && event.target.value !== stored) {void writeAddress(file.name, event.target.value.trim())}}} />
        <small>The web address that leads to your server. You can change it later.</small></label>
      <label>Key<input name="key" defaultValue={link.get('setup') ?? ''} required autoCapitalize="characters" autoComplete="off" spellCheck={false} />
        <small>Your server shows it when it starts. Without it, nobody can take over your server.</small></label>
      {problem && <Notice alert>{problem}</Notice>}
      <div className="toolbar"><button type="submit" className="primary" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button></div>
    </form>
  </section>
}

/** The program for Windows. The version keeps an older one in some cache out of the way. */
export const installer = '/uduzgak-server.exe?v=' + import.meta.env.VITE_VERSION

/** Only the website has it. Undefined while asking. */
function useInstaller() {
  const [found, setFound] = useState<boolean>()
  useEffect(() => {
    let current = true
    const tell = (answer: boolean) => {if (current) {setFound(answer)}}
    fetch(installer, { method: 'HEAD' }).then(
      response => tell(response.ok && (response.headers.get('Content-Type') ?? '').startsWith('application/')), () => tell(false))
    return () => {current = false}
  }, [])
  return found
}

function WindowsSteps() {
  return <>
    <p className="download"><a className="button primary" href={installer} download>Download for Windows</a></p>
    <ol className="steps">
      <li>Open the file you downloaded. Windows does not know it yet, so it may warn you. Choose <strong>More info</strong> and then <strong>Run anyway</strong>.</li>
      <li>A page opens in your browser. Wait until it says that the server is ready.</li>
      <li>Choose <strong>Connect it to my account</strong>.</li>
    </ol>
    <p>It starts with Windows from now on. Others can open what you share while that computer is on. You can remove it like any other app. You do not need the form below.</p>
  </>
}

function DockerSteps({ home }: { home: boolean }) {
  const website = location.origin === 'https://uduzgak.com' ? '' : '\nWEBSITE=' + location.origin
  return <>
    <ol className="steps">
      <li>Install <a href="https://docs.docker.com/get-docker/" target="_blank" rel="noreferrer">Docker</a> on that computer, and open it.</li>
      <li>Download <a href="https://github.com/ysoktar/uduzgak/archive/refs/heads/main.zip">uduzgak</a> there, and unpack it.</li>
      {home ? <li>Give it an address. At <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare</a>, create a tunnel and copy its token. Add your address to the tunnel, with the service <code>http://files:4180</code>.</li>
        : <li>Point your address at that server, where you bought the domain. Ports 80 and 443 have to be open.</li>}
      <li>In its folder <strong>file-server</strong>, copy the file <code>example.env</code>, name the copy <code>.env</code>, and fill in these lines:
        <pre className="plain">{(home ? 'COMPOSE_PROFILES=tunnel\nTUNNEL_TOKEN=the token you copied' : 'COMPOSE_PROFILES=direct\nDOMAIN=files.example.com') + website}</pre></li>
      <li>Open a terminal in that folder, and start the server:<pre className="plain">docker compose up -d --build</pre></li>
      <li>Let it show its key, and copy that:<pre className="plain">docker compose logs files</pre></li>
    </ol>
    <p>It also shows a link. Opening that fills in the key for you.</p>
  </>
}

/** How to get a server running, for someone who never did. */
function Steps() {
  const hasInstaller = useInstaller()
  const [chosen, setChosen] = useState<string>()
  if (hasInstaller === undefined) {return null}
  const places = [...hasInstaller ? [{ id: 'windows', name: 'Windows' }] : [], { id: 'home', name: hasInstaller ? 'Mac, Linux' : 'At home' }, { id: 'rented', name: 'Rented' }]
  const at = chosen ?? places[0].id
  return <section aria-labelledby="steps-title">
    <h2 id="steps-title">Start your server</h2>
    <p>It is a program on a computer that stays on. If it runs already, go on below.</p>
    <div className="toolbar"><fieldset className="switch">
      <legend className="hidden">Where it runs</legend>
      {places.map(({ id, name }) => <label key={id}><input type="radio" name="at" checked={at === id} onChange={() => setChosen(id)} />{name}</label>)}
    </fieldset></div>
    {at === 'windows' ? <WindowsSteps /> : <DockerSteps home={at === 'home'} />}
  </section>
}

/** A .server file that no server uses yet, or the same without a file. A link from a server comes here too. */
export function SetupView({ hash, file: opened }: { hash: string; file?: Node }) {
  const { embed, root, folder } = useWorkspace()
  const file = opened ?? root.children?.find(node => node.kind === 'server' && isLocal(node))
  const [address, setAddress] = useState<string>()
  const name = file?.name
  useEffect(() => {
    let current = true
    void (name ? readAddress(name).catch(() => '') : Promise.resolve('')).then(found => {if (current) {setAddress(found)}})
    return () => {current = false}
  }, [name])
  const link = new URLSearchParams(hash.slice(1))
  const connect = address !== undefined && <Connect key={name + hash} file={file} stored={address} link={link} />
  if (link.get('setup')) {return <div className="people">{connect}</div>}
  return <div className="people">
    <p>{folder.state === 'ready' ? 'You can work without a server. With one, others can open the folders you choose, and so can your other devices. It gets a copy of those folders and nothing else.'
      : 'A server keeps your files and lets others open the folders you choose.'} You run it yourself, so your files stay with you.</p>
    {embed && <Embed />}
    <Steps />
    {connect}
  </div>
}
