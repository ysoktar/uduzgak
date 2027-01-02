import { useState } from 'react'
import { copyState } from './copies'
import { messageOf, useLive } from './hooks'
import { chooseFolder, forgetFolder, localPlace } from './local'
import { Notice } from './ui'
import { useWorkspace } from './workspace'

/** The second page after creating an account. */
export function FolderStep({ me, done }: { me: string; done: () => void }) {
  const [error, setError] = useState<string>()
  return <main className="sign-in">
    <h1>Where should your files go?</h1>
    <p>Choose a folder on this computer. Your lists, notes and chats are ordinary files in it, so they work without a server and without the internet.</p>
    <p className="hint">Make a new folder, for example “uduzgak” in your documents. If you choose one that has other things in it, a folder “uduzgak” is made inside. The browser then asks whether this page may change files there.</p>
    {error && <Notice alert>{error}</Notice>}
    <div className="toolbar">
      <button type="button" className="primary" autoFocus onClick={() => {
        chooseFolder(me).then(chosen => {if (chosen) {done()}}, (error_: unknown) => setError(messageOf(error_)))
      }}>Choose a folder</button>
      <button type="button" className="quiet" onClick={done}>Not now</button>
    </div>
  </main>
}

/** Says what keeps the files on this computer from showing, and the button that fixes it. */
export function FolderNotice() {
  const { me, folder: { state, name }, perform } = useWorkspace()
  if (state === 'none') {
    return <div className="notice first-step" role="status">
      <span><strong>Choose where your files go</strong>An ordinary folder on this computer. You need no server for it.</span>
      <button type="button" className="primary" onClick={() => {void perform(() => chooseFolder(me))}}>Choose a folder</button>
    </div>
  }
  if (state !== 'locked' && state !== 'missing') {return null}
  return <div className="notice" role="status">
    <span>{state === 'locked' ? 'The browser asks again before it opens your folder “' + name + '”.' : 'Your folder “' + name + '” is no longer where it was.'}</span>
    <button type="button" className="primary" onClick={() => {void perform(() => chooseFolder(me, state === 'missing'))}}>{state === 'locked' ? 'Open my files' : 'Choose it again'}</button>
  </div>
}

function Copies() {
  const { data } = useLive(() => Promise.resolve(copyState()), 1)
  if (!data) {return null}
  const { busy, failed, at } = data
  return <>
    <p role="status">{at ? 'Everything is here, as of ' + new Date(at).toLocaleTimeString() + '.' : busy ? 'Copying…' : 'Nothing has been copied yet.'}</p>
    {failed.length > 0 && <p>Not copied, because this computer does not allow the name or the file: {failed.slice(0, 10).join(', ')}{failed.length > 10 && ' and ' + (failed.length - 10) + ' more'}.</p>}
  </>
}

/** Your files are an ordinary folder. This page says which one, and what serves it. */
export function ThisComputer() {
  const { me, folder, servers, target, setTarget, perform, notify } = useWorkspace()
  const [leaving, setLeaving] = useState(false)
  const { state, name } = folder
  if (state === 'unsupported') {
    return <div className="people">
      <p>This browser cannot keep files in a folder. Chrome and Edge on a computer can. Here you can use what is on your servers, and the folders others share with you.</p>
    </div>
  }
  if (state === 'none') {
    return <div className="people">
      <p>Keep your files in an ordinary folder on this computer. You need no server for that, other programs can open them too, and they stay here when the internet does not work.</p>
      <div className="toolbar"><button type="button" className="primary" onClick={() => {void perform(() => chooseFolder(me))}}>Choose a folder</button></div>
      <p className="hint">Make a new folder, for example “uduzgak” in your documents. If you choose one that has other things in it, a folder “uduzgak” is made inside.</p>
    </div>
  }
  const offered = servers.some(({ id }) => id !== localPlace)
  return <div className="people">
    <FolderNotice />
    {state === 'ready' && <>
      <section aria-labelledby="folder-title">
        <h2 id="folder-title">Your files are in “{name}”</h2>
        <p>It is an ordinary folder on this computer. What you change there shows up here, and the other way round. Deleted items stay in the folder “.trash” in it. Back it up like your other files.</p>
        {offered && <label className="check"><input type="checkbox" checked={target === localPlace} disabled={target === localPlace} onChange={() => setTarget(localPlace)} />Keep what I create in the root folder on this computer</label>}
      </section>
      <section aria-labelledby="copies-title">
        <h2 id="copies-title">Copies from servers</h2>
        <p>What is on your servers, and what others share with you, is copied into this folder while the app is open. When a server does not answer, you can still read the copies.</p>
        <Copies />
        <p className="hint">Change shared files here in the app. If you change a copy in another program, your version stays next to it as “(changed on this computer)”, and others do not get it.</p>
      </section>
    </>}
    <section aria-labelledby="other-title">
      <h2 id="other-title">Another folder</h2>
      {leaving ? <>
        <p>The files stay on the disk. They only leave this app, until you choose the same folder again.</p>
        <div className="toolbar">
          <button type="button" className="danger" onClick={() => {void perform(() => forgetFolder(me)).then(done => {if (done) {notify('The app no longer uses that folder.')}})}}>Stop using it</button>
          <button type="button" onClick={() => setLeaving(false)}>Keep it</button>
        </div>
      </> : <div className="toolbar">
        <button type="button" onClick={() => {void perform(() => chooseFolder(me, true))}}>Choose another folder</button>
        <button type="button" onClick={() => setLeaving(true)}>Stop using this folder…</button>
      </div>}
    </section>
  </div>
}
