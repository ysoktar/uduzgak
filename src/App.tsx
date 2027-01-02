import { useEffect, useEffectEvent, useState } from 'react'
import { isUnreachable, readAccount, setIdentity } from './api'
import type { Account } from './api'
import { Desk } from './Desk'
import { messageOf } from './hooks'
import { findIdentity, forgetIdentities, keepIdentity } from './identity'
import type { Entered, Identity } from './identity'
import { usesFolder } from './local'
import { RecoveryStep } from './RecoveryCode'
import { SignIn } from './SignIn'
import { FolderStep } from './ThisComputer'

const lastPerson = 'uduzgak.person'

export function App() {
  const [account, setAccount] = useState<Account>()
  const [error, setError] = useState<string>()
  /** Pages that only someone new sees. */
  const [recovery, setRecovery] = useState<string>()
  const [choosing, setChoosing] = useState(false)

  function show(next: Account, identity?: Identity) {
    setIdentity(identity, load)
    // Everything on servers and in your folder opens even when the website cannot be reached.
    if (identity) {localStorage.setItem(lastPerson, identity.username)}
    else {localStorage.removeItem(lastPerson)}
    setAccount(identity ? next : { ...next, username: null })
    setError(undefined)
  }

  async function enter({ account: next, identity, code }: Entered) {
    await keepIdentity(identity)
    setRecovery(code)
    setChoosing(code !== undefined && window.showDirectoryPicker !== undefined && !usesFolder(identity.username))
    show(next, identity)
  }

  async function open() {
    try {
      const next = await readAccount('account')
      const identity = next.username ? await findIdentity(next.username) : undefined
      // Without the key of this account, the browser has to open it again with the password.
      show(next, identity?.key === next.key ? identity : undefined)
    } catch (error_) {
      const last = localStorage.getItem(lastPerson)
      const identity = last && isUnreachable(error_) ? await findIdentity(last) : undefined
      if (identity) {show({ username: identity.username, embed: false, demo: false }, identity)}
      else {setError(messageOf(error_))}
    }
  }
  function load() {void open()}
  const start = useEffectEvent(load)
  useEffect(() => start(), [])

  if (error) {
    return <main className="center"><p role="alert">{error}</p><button type="button" onClick={load}>Try again</button></main>
  }
  if (!account) {return null}
  const { username } = account
  if (!username) {return <SignIn account={account} enter={enter} />}
  if (recovery) {return <RecoveryStep me={username} code={recovery} done={() => setRecovery(undefined)} />}
  if (choosing) {return <FolderStep me={username} done={() => setChoosing(false)} />}
  return <Desk key={username} me={username} name={account.name ?? ''} embed={account.embed} enter={next => setAccount({ ...account, ...next })} signedOut={() => {
    forgetIdentities().then(load, load)
  }} />
}
