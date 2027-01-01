import { useEffect, useEffectEvent, useState } from 'react'
import { isUnreachable, readAccount, setAccount as setRequestAccount } from './api'
import type { Account } from './api'
import { Desk } from './Desk'
import { messageOf } from './hooks'
import { usesFolder } from './local'
import { SignIn } from './SignIn'
import { FolderStep } from './ThisComputer'

const lastPerson = 'uduzgak.person'

export function App() {
  const [account, setAccount] = useState<Account>()
  const [error, setError] = useState<string>()
  const [created, setCreated] = useState(false)

  function enter(next: Account, isNew = false) {
    setRequestAccount(next.username ?? '', load)
    // Your own files open even when the account service cannot be reached.
    if (next.username) {localStorage.setItem(lastPerson, next.username)}
    else {localStorage.removeItem(lastPerson)}
    setCreated(isNew && window.showDirectoryPicker !== undefined && next.username !== null && !usesFolder(next.username))
    setAccount(next)
    setError(undefined)
  }

  function load() {
    readAccount('account').then(next => enter(next), (error_: unknown) => {
      const last = localStorage.getItem(lastPerson)
      if (last && isUnreachable(error_) && usesFolder(last)) {enter({ username: last, embed: false, demo: false })}
      else {setError(messageOf(error_))}
    })
  }
  const start = useEffectEvent(load)
  useEffect(() => start(), [])

  if (error) {
    return <main className="center"><p role="alert">{error}</p><button type="button" onClick={load}>Try again</button></main>
  }
  if (!account) {return null}
  if (!account.username) {return <SignIn account={account} enter={enter} />}
  if (created) {return <FolderStep me={account.username} done={() => setCreated(false)} />}
  return <Desk key={account.username} me={account.username} name={account.name ?? ''} embed={account.embed} enter={enter} />
}
