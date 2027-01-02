import { useState } from 'react'
import { saveFile } from './api'

/** The code, and ways to keep it. */
export function RecoveryCode({ me, code }: { me: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return <div className="invite">
    <output className="folder-id" aria-label="Recovery code">{code}</output>
    <div className="toolbar">
      <button type="button" onClick={() => {
        void navigator.clipboard.writeText(code).then(() => setCopied(true))
      }}>{copied ? 'Copied' : 'Copy'}</button>
      <button type="button" onClick={() => saveFile('uduzgak recovery code.txt', new Blob(['Recovery code for ' + me + ' on ' + location.host + '\n\n' + code + '\n\nIt opens your account when you forget your password. Keep it to yourself.\n'], { type: 'text/plain' }))}>Download</button>
    </div>
  </div>
}

/** The first page after creating an account. */
export function RecoveryStep({ me, code, done }: { me: string; code: string; done: () => void }) {
  const [kept, setKept] = useState(false)
  return <main className="sign-in">
    <h1>Keep this recovery code</h1>
    <p>If you ever forget your password, this code opens your account. Nobody can send you another one, because nobody else can open your account, not even we.</p>
    <RecoveryCode me={me} code={code} />
    <p className="hint">Write it down or put it in your password manager. Whoever has it can sign in as you.</p>
    <label className="check"><input type="checkbox" checked={kept} onChange={event => setKept(event.target.checked)} />I have kept it somewhere safe</label>
    <div className="toolbar"><button type="button" className="primary" disabled={!kept} onClick={done}>Go on</button></div>
  </main>
}
