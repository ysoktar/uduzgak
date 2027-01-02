import { useState } from 'react'
import { changeAccount } from './api'
import { messageOf } from './hooks'
import { resetPassword } from './identity'
import type { Entered } from './identity'
import { Notice } from './ui'

/** What a link from one of our emails leads to. */
export function readEmailLink(hash: string) {
  const parts = new URLSearchParams(hash.slice(1))
  const [confirm, reset] = [parts.get('confirm'), parts.get('reset')]
  const name = parts.get('name') ?? ''
  return confirm ? { confirm, name } : reset ? { reset, name } : undefined
}

/** The link stays out of the history, where the next person at this computer could find it. */
function leave() {location.replace('#/')}

/** It waits for a click, because some mailboxes open every link to check it. */
export function ConfirmEmail({ secret, name }: { secret: string; name: string }) {
  const [state, setState] = useState<'busy' | 'done'>()
  const [error, setError] = useState<string>()
  return <main className="sign-in">
    <h1>{state === 'done' ? 'Confirmed' : 'Confirm your email address'}</h1>
    <p>{state === 'done' ? 'If you forget your password, we can send you a link now.' : 'The address that got this link will belong to the account ' + name + '.'}</p>
    {error && <Notice alert>{error}</Notice>}
    <div className="toolbar">
      {state === 'done' ? <button type="button" className="primary" onClick={leave}>Go on</button> : <>
        <button type="button" className="primary" disabled={state === 'busy'} onClick={() => {
          setState('busy')
          setError(undefined)
          changeAccount('account/confirm', { secret }).then(() => setState('done'), (error_: unknown) => {
            setError(messageOf(error_))
            setState(undefined)
          })
        }}>Yes, it is mine</button>
        <button type="button" onClick={leave}>No</button>
      </>}
    </div>
  </main>
}

export function NewPassword({ secret, name, enter }: { secret: string; name: string; enter: (entered: Entered) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  return <main className="sign-in">
    <h1>Choose a new password</h1>
    <p>For the account <strong>{name}</strong>. If you still have your recovery code, <a href="#/">use that instead</a>, and everything stays as it is.</p>
    <p>Nobody can open your old key from here, so you get a new one. Your files stay where they are, but:</p>
    <ul className="points">
      <li>People who share folders with you have to accept your new key first.</li>
      <li>If you have a server, connect it again with the key it shows.</li>
    </ul>
    <form onSubmit={event => {
      event.preventDefault()
      const password = String(new FormData(event.currentTarget).get('password'))
      setBusy(true)
      setError(undefined)
      resetPassword(name, secret, password).then(enter).then(leave, (error_: unknown) => {
        setError(messageOf(error_))
        setBusy(false)
      })
    }}>
      <input type="hidden" name="username" autoComplete="username" value={name} />
      <label>New password<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" aria-describedby="password-hint" />
        <small id="password-hint">At least 12 characters. A few random words are good. It never leaves this browser.</small></label>
      {error && <Notice alert>{error}</Notice>}
      <button type="submit" className="primary" disabled={busy}>{busy ? 'One moment…' : 'Set the new password'}</button>
    </form>
  </main>
}

/** For someone without their password and their recovery code. */
export function AskForLink({ back }: { back: () => void }) {
  const [state, setState] = useState<'busy' | 'sent'>()
  const [error, setError] = useState<string>()
  return <main className="sign-in">
    <h1>{state === 'sent' ? 'Look at your email' : 'Get a link by email'}</h1>
    <p>{state === 'sent' ? 'If this account has a confirmed email address, a link is on its way. It works once, for an hour. Look in the spam folder too.'
      : 'This works if you added an email address to your account and confirmed it.'}</p>
    <form onSubmit={event => {
      event.preventDefault()
      const name = String(new FormData(event.currentTarget).get('username'))
      setState('busy')
      setError(undefined)
      changeAccount('account/forgot', { name }).then(() => setState('sent'), (error_: unknown) => {
        setError(messageOf(error_))
        setState(undefined)
      })
    }}>
      {state !== 'sent' && <>
        <label>Username or email<input name="username" required autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
        {error && <Notice alert>{error}</Notice>}
        <button type="submit" className="primary" disabled={state === 'busy'}>Send me a link</button>
      </>}
      <button type="button" className="link" onClick={back}>Back</button>
    </form>
  </main>
}
