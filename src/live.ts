import { useEffect } from 'react'
import { readChanges, serverOf } from './api'
import type { Changed, Here } from './api'
import { localPlace } from './local'

type Listener = (changed: Changed) => void
const listeners = new Set<Listener>()

/** Calls back as soon as something changed on the server of the page. */
export function onChange(listener: Listener) {
  listeners.add(listener)
  return () => {listeners.delete(listener)}
}

let here: Array<Here> = []
const watchers = new Set<() => void>()
/** Who else has the file of the page open. */
export const whoIsHere = () => here
export function onHere(watcher: () => void) {
  watchers.add(watcher)
  return () => {watchers.delete(watcher)}
}
function setHere(next: Array<Here>) {
  if (JSON.stringify(here) === JSON.stringify(next)) {return}
  here = next
  for (const watcher of watchers) {watcher()}
}

const pause = (seconds: number) => new Promise(resolve => {setTimeout(resolve, seconds * 1000)})

function visible() {
  return new Promise<void>(resolve => {
    if (!document.hidden) {
      resolve()
      return
    }
    document.addEventListener('visibilitychange', () => resolve(), { once: true })
  })
}

async function follow(path: string, signal: AbortSignal) {
  let since: number | undefined
  while (!signal.aborted) {
    await visible()
    try {
      const answer = await readChanges(path, since, signal)
      if (signal.aborted) {return}
      since = answer.count
      const { changed } = answer
      if (changed && changed !== 'here') {for (const listener of listeners) {listener(changed)}}
      setHere(answer.here)
    } catch {
      if (signal.aborted) {return}
      setHere([])
      // The page still asks every few seconds, which also tells when the server is off.
      await pause(5)
    }
  }
}

/**
 * Keeps one request waiting at the server of what the page shows, which answers when something changed.
 * Only one, because browsers allow few at a time.
 */
export function useChanges(path: string) {
  useEffect(() => {
    if (!path || serverOf(path) === localPlace) {return}
    const controller = new AbortController()
    void follow(path, controller.signal)
    return () => {
      controller.abort()
      setHere([])
    }
  }, [path])
}
