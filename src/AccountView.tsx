import { useState } from 'react'
import { changeAccount, readAccount } from './api'
import type { Account } from './api'
import { useLive } from './hooks'
import { Notice } from './ui'
import { useWorkspace } from './workspace'

function Profile({ account, enter }: { account: Account; enter: (account: Account) => void }) {
  const { perform, notify } = useWorkspace()
  return <form className="account-form" onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void perform(async () => {
      enter(await changeAccount('account/profile', { name: String(data.get('name')), email: String(data.get('email')) }))
    }).then(done => {if (done) {notify('Saved your account.')}})
  }}>
    <label>Name<input name="name" key={account.name} defaultValue={account.name ?? ''} maxLength={80} autoComplete="name" placeholder="Optional" /></label>
    <label>Email<input name="email" key={account.email} type="email" defaultValue={account.email ?? ''} maxLength={254} autoComplete="email" placeholder="Optional" /></label>
    <p className="hint">Nobody else can see these, and nothing is sent to the address yet. Later you can reset your password with it.</p>
    <div className="toolbar"><button type="submit" className="primary">Save</button></div>
  </form>
}

function Password() {
  const { me, perform, notify } = useWorkspace()
  const [changing, setChanging] = useState(false)
  if (!changing) {return <div className="toolbar"><button type="button" onClick={() => setChanging(true)}>Change password…</button></div>}
  return <form className="account-form" onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void perform(() => changeAccount('account/password', { current: String(data.get('current')), password: String(data.get('password')) })).then(done => {
      if (!done) {return}
      setChanging(false)
      notify('Changed your password. Other devices are signed out.')
    })
  }}>
    <input type="hidden" name="username" autoComplete="username" value={me} />
    <label>Current password<input name="current" type="password" required autoFocus maxLength={256} autoComplete="current-password" /></label>
    <label>New password<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" aria-describedby="new-password-hint" />
      <small id="new-password-hint">At least 12 characters. This signs you out on your other devices.</small></label>
    <div className="toolbar">
      <button type="submit" className="primary">Change password</button>
      <button type="button" onClick={() => setChanging(false)}>Cancel</button>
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
    <section aria-labelledby="password-title">
      <h2 id="password-title">Password</h2>
      {account.demo && me.startsWith('demo-') ? <p>The demo users share one password.</p> : <Password />}
    </section>
    <p className="hint">uduzgak {import.meta.env.VITE_VERSION}</p>
  </div>
}
