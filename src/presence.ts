import { useEffect, useSyncExternalStore } from 'react'
import { change, isUnreachable } from './api'
import type { Here, Node } from './api'
import { onHere, whoIsHere } from './live'
import { isLocal } from './workspace'

const beat = 20_000
const pause = 200

/** Where you are in the file: a cursor in a text, a task in a list. */
type Spot = Omit<Here, 'name'>
let findSpot: (() => Spot) | undefined
const watchers = new Set<() => void>()

/** The view of a file says how to find out where you are in it. */
export function offerSpot(find: () => Spot) {
  findSpot = find
  spotMoved()
  return () => {
    if (findSpot !== find) {return}
    findSpot = undefined
    spotMoved()
  }
}

export function spotMoved() {
  for (const watcher of watchers) {watcher()}
}

/** The others who have this file open. */
export function useOthers() {
  return useSyncExternalStore(onHere, whoIsHere)
}

/** The names of those who are at one place, like a task. A text, so only the places that change are drawn again. */
export function useNamesAt(spot: string) {
  const names = useSyncExternalStore(onHere, () => whoIsHere().flatMap(other => other.spot === spot ? [other.name] : []).join(' '))
  return names ? names.split(' ') : []
}

const shared = new Set<Node['kind']>(['note', 'doc', 'list', 'chat', 'people'])

/** Tells the others that you have this file open, and where you are in it. */
export function usePresence(node?: Node) {
  const path = node && shared.has(node.kind) && !node.problem && !node.copy && !isLocal(node) ? node.path : undefined
  useEffect(() => {
    if (!path) {return}
    const file = path
    const page = crypto.randomUUID()
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = ''
    let sentAt = 0
    let sending: Promise<unknown> = Promise.resolve()
    function send(body: { gone: true } | Spot) {
      // One after the other, so an older place never arrives last.
      sending = sending.then(() => change('here', file, { page, ...body })).catch((error: unknown) => {
        // Whether the file itself can be saved shows elsewhere. The next beat tries again.
        if (!isUnreachable(error)) {last = ''}
      })
    }
    function tell() {
      timer = undefined
      if (document.hidden) {return}
      const spot = findSpot?.() ?? {}
      const next = JSON.stringify(spot)
      if (next === last && Date.now() - sentAt < beat - pause) {return}
      last = next
      sentAt = Date.now()
      send(spot)
    }
    function soon() {timer ??= setTimeout(tell, pause)}
    function leave() {
      clearTimeout(timer)
      timer = undefined
      last = ''
      send({ gone: true })
    }
    const look = () => {if (document.hidden) {leave()} else {soon()}}
    const beating = setInterval(soon, beat)
    watchers.add(soon)
    document.addEventListener('visibilitychange', look)
    window.addEventListener('pagehide', leave)
    soon()
    return () => {
      clearInterval(beating)
      watchers.delete(soon)
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [path])
}
