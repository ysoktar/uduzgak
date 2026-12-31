import { useEffect, useEffectEvent, useState } from 'react'
import { isUnreachable, readAccount, setAccount as setRequestAccount } from './api'
import type { Account } from './api'
import { Desk } from './Desk'
import { messageOf } from './hooks'
import { usesFolder } from './local'
import { SignIn } from './SignIn'

const lastPerson = 'uduzgak.person'

export function App() {
  const [account, setAccount] = useState<Account>()
  const [error, setError] = useState<string>()

  function enter(next: Account) {
    setRequestAccount(next.username ?? '', load)
    // Your own files open even when the account service cannot be reached.
    if (next.username) {localStorage.setItem(lastPerson, next.username)}
    else {localStorage.removeItem(lastPerson)}
    setAccount(next)
    setError(undefined)
  }

  function load() {
    readAccount('account').then(enter, (error_: unknown) => {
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
  return <Desk key={account.username} me={account.username} embed={account.embed} enter={enter} />
}
