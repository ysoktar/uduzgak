import { useState } from 'react'
import { demoPassword, demoUsers } from '../shared/demo-users.mjs'
import type { Account } from './api'
import { setConnected } from './connections'
import { AskForLink } from './EmailLinks'
import { messageOf } from './hooks'
import { recover, signIn, signUp } from './identity'
import type { Entered } from './identity'
import { Notice } from './ui'

type Way = 'sign in' | 'sign up' | 'recover' | 'email'
const names: Record<Way, string> = { 'sign in': 'Sign in', 'sign up': 'Create account', recover: 'Set the new password', email: '' }

export function SignIn({ account, enter }: { account: Account; enter: (entered: Entered) => Promise<void> }) {
  const [way, setWay] = useState<Way>('sign in')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const creating = way === 'sign up'

  async function submit(open: () => Promise<Entered>) {
    setBusy(true)
    setError(undefined)
    try {
      const entered = await open()
      const { username, folders } = entered.account
      if (username && folders) {setConnected(username, folders)}
      await enter(entered)
    } catch (error_) {
      setError(messageOf(error_))
      setBusy(false)
    }
  }

  function change(next: Way) {
    setWay(next)
    setError(undefined)
  }

  if (way === 'email') {return <AskForLink back={() => change('recover')} />}

  return <main className="sign-in">
    <h1><span className="slash">/</span>uduzgak</h1>
    <p>{way === 'recover' ? 'The recovery code is the one you got when you created your account.' + (account.mail ? '' : ' Without it nobody can open the account again, because nobody else has your key.')
      : location.hash.startsWith('#join=') ? 'Someone shared a folder with you. Sign in to open it.' : 'Tasks, notes and chats are files. Put them in folders, and share the folders.'}</p>
    <form onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const text = (name: string) => String(data.get(name) ?? '')
      const [username, password] = [text('username'), text('password')]
      void submit(() => way === 'sign in' ? signIn(username, password) : way === 'recover' ? recover(username, text('code'), password)
        : signUp(username, password, { name: text('name'), email: text('email') }))
    }}>
      <label>Username<input name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
      {way === 'recover' && <label>Recovery code<input name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="4T9WX-0C7HM-QZ2RD-81KVA-E6N3P" /></label>}
      <label>{way === 'recover' ? 'New password' : 'Password'}
        <input name="password" type="password" required minLength={way === 'sign in' ? undefined : 12} maxLength={256}
          autoComplete={way === 'sign in' ? 'current-password' : 'new-password'} aria-describedby={way === 'sign in' ? undefined : 'password-hint'} />
        {way !== 'sign in' && <small id="password-hint">At least 12 characters. A few random words are good. It never leaves this browser.</small>}
      </label>
      {creating && <>
        <label><span>Name <small>(optional)</small></span><input name="name" maxLength={80} autoComplete="name" /></label>
        {account.mail && <label><span>Email <small>(optional)</small></span>
          <input name="email" type="email" maxLength={254} autoComplete="email" aria-describedby="email-hint" />
          <small id="email-hint">For a forgotten password, and when someone shares a folder with you. Only you can see it.</small>
        </label>}
      </>}
      {error && <Notice alert>{error}</Notice>}
      <button type="submit" className="primary" disabled={busy}>{busy ? 'One moment…' : names[way]}</button>
      {way === 'sign in' ? <>
        <button type="button" className="link" onClick={() => change('sign up')}>Create an account</button>
        <button type="button" className="link" onClick={() => change('recover')}>I forgot my password</button>
      </> : <>
        {way === 'recover' && account.mail && <button type="button" className="link" onClick={() => change('email')}>I do not have the code</button>}
        <button type="button" className="link" onClick={() => change('sign in')}>{creating ? 'I already have an account' : 'Back'}</button>
      </>}
    </form>
    {account.demo && way === 'sign in' && <section aria-labelledby="demo-title">
      <h2 id="demo-title">Try it with a demo user</h2>
      <p>They share folders with each other. Open a second one in a private window to see both sides.</p>
      <ul className="demo-users">
        {demoUsers.map(({ username, role }) => <li key={username}>
          <button type="button" disabled={busy} onClick={() => {void submit(() => signIn(username, demoPassword))}}>
            <strong>{username}</strong><span>{role}</span>
          </button>
        </li>)}
      </ul>
      <p><small>Password for all four: <code>{demoPassword}</code>. {account.demo === 'public' ? 'Everyone can use them, so write nothing private. Everything is put back once a day.' : 'They only work on this computer.'}</small></p>
    </section>}
  </main>
}
