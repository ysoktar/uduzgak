import { useState } from 'react'
import { newKey } from '../shared/ids.mjs'
import { changeAccount, myCode, readAccount } from './api'
import type { Account } from './api'
import { useLive } from './hooks'
import { changeEmail, changePassword, renewRecovery } from './identity'
import { RecoveryCode } from './RecoveryCode'
import { Notice } from './ui'
import { useWorkspace } from './workspace'

function Profile({ account, enter }: { account: Account; enter: (account: Account) => void }) {
  const { perform, notify } = useWorkspace()
  return <form className="account-form" onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void perform(async () => {
      enter(await changeAccount('account/profile', { name: String(data.get('name')) }))
    }).then(done => {if (done) {notify('Saved your account.')}})
  }}>
    <label>Name<input name="name" key={account.name} defaultValue={account.name ?? ''} maxLength={80} autoComplete="name" placeholder="Optional" /></label>
    <p className="hint">Nobody else can see it.</p>
    <div className="toolbar"><button type="submit" className="primary">Save</button></div>
  </form>
}

/** What the address is for, and whether it works. Changing it needs the password, because whoever has the mailbox can take over the account. */
function Email({ account, show }: { account: Account; show: (account: Account) => void }) {
  const { me, perform, notify } = useWorkspace()
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  const { email, confirmed } = account
  const sent = 'We sent a link to that address. Open it to confirm the address.'
  if (changing) {
    return <form className="account-form" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const next = String(data.get('email')).trim()
      setBusy(true)
      void perform(async () => show(await changeEmail(me, String(data.get('current')), next))).then(async done => {
        setBusy(false)
        if (!done) {return}
        setChanging(false)
        notify(next ? sent : 'Removed your email address.')
      })
    }}>
      <input type="hidden" name="username" autoComplete="username" value={me} />
      <label>Email<input name="email" type="email" defaultValue={email ?? ''} autoFocus maxLength={254} autoComplete="email" placeholder="None" /></label>
      <label>Current password<input name="current" type="password" required maxLength={256} autoComplete="current-password" /></label>
      <div className="toolbar">
        <button type="submit" className="primary" disabled={busy}>{busy ? 'One moment…' : 'Save'}</button>
        <button type="button" onClick={() => setChanging(false)}>Cancel</button>
      </div>
    </form>
  }
  return <>
    {email ? <p><strong className="address">{email}</strong>{confirmed ? '' : ' is not confirmed yet. Open the link we sent to it.'}</p>
      : <p>With an email address, you can choose a new password even without your recovery code. We can also tell you when someone shares a folder with you.</p>}
    <div className="toolbar">
      {email && !confirmed && <button type="button" className="primary" disabled={busy} onClick={() => {
        setBusy(true)
        void perform(async () => show(await changeAccount('account/email-link', {}))).then(done => {
          setBusy(false)
          if (done) {notify(sent)}
        })
      }}>Send a link</button>}
      <button type="button" onClick={() => setChanging(true)}>{email ? 'Change email…' : 'Add an email…'}</button>
    </div>
    {account.news !== undefined && <label className="check"><input type="checkbox" checked={account.news} onChange={event => {
      const on = event.target.checked
      void perform(async () => show(await changeAccount('account/news', { on })))
    }} />Tell me when someone shares a folder with me</label>}
    <p className="hint">Nobody else can see your address. Resend, the service that delivers our emails, sees it when it delivers one.</p>
  </>
}

/** Both need the current password, because only it opens the lock around your key. */
function Secrets() {
  const { me, perform, notify } = useWorkspace()
  const [changing, setChanging] = useState<'password' | 'code'>()
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState<string>()
  if (code) {
    return <>
      <p>This is your new recovery code. The one before no longer works.</p>
      <RecoveryCode me={me} code={code} />
      <div className="toolbar"><button type="button" className="primary" onClick={() => setCode(undefined)}>I have kept it</button></div>
    </>
  }
  if (!changing) {
    return <>
      <p>Your password opens your key on a new device. If you forget it, the recovery code helps.</p>
      <div className="toolbar">
        <button type="button" onClick={() => setChanging('password')}>Change password…</button>
        <button type="button" onClick={() => setChanging('code')}>New recovery code…</button>
      </div>
    </>
  }
  return <form className="account-form" onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const current = String(data.get('current'))
    const next = newKey()
    setBusy(true)
    void perform(() => changing === 'password' ? changePassword(me, current, String(data.get('password'))) : renewRecovery(me, current, next)).then(done => {
      setBusy(false)
      if (!done) {return}
      setChanging(undefined)
      if (changing === 'code') {setCode(next)}
      else {notify('Changed your password. Other devices are signed out.')}
    })
  }}>
    <input type="hidden" name="username" autoComplete="username" value={me} />
    <label>Current password<input name="current" type="password" required autoFocus maxLength={256} autoComplete="current-password" /></label>
    {changing === 'password' && <label>New password<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" aria-describedby="new-password-hint" />
      <small id="new-password-hint">At least 12 characters. This signs you out on your other devices.</small></label>}
    <div className="toolbar">
      <button type="submit" className="primary" disabled={busy}>{busy ? 'One moment…' : changing === 'password' ? 'Change password' : 'Make a new code'}</button>
      <button type="button" onClick={() => setChanging(undefined)}>Cancel</button>
    </div>
  </form>
}

export function AccountView({ enter }: { enter: (account: Account) => void }) {
  const { me } = useWorkspace()
  // Asked again here: the app also opens without the account service, and then knows only the username.
  const { data: account, error, set } = useLive(() => readAccount('account'), 60)
  if (error) {return <Notice alert>{error}</Notice>}
  if (!account) {return null}
  return <div className="people">
    <section aria-labelledby="about-title">
      <h2 id="about-title">About you</h2>
      <p>Your username is <strong>{me}</strong>. Others use it to let you into their folders, so it cannot change.</p>
      <Profile account={account} enter={next => {
        set(next)
        enter(next)
      }} />
    </section>
    {account.mail && !me.startsWith('demo-') && <section aria-labelledby="email-title">
      <h2 id="email-title">Email</h2>
      <Email account={account} show={set} />
    </section>}
    <section aria-labelledby="code-title">
      <h2 id="code-title">Your code</h2>
      <p>It stands for your key, which proves to servers that you are you. When someone asks for your code, tell them this one yourself, not through someone else. It is not a secret.</p>
      <div className="invite"><output className="folder-id" aria-label="Your code">{myCode()}</output></div>
    </section>
    <section aria-labelledby="password-title">
      <h2 id="password-title">Password</h2>
      {me.startsWith('demo-') ? <p>The demo users share one password.</p> : <Secrets />}
    </section>
    <p className="hint">uduzgak {import.meta.env.VITE_VERSION}</p>
  </div>
}
