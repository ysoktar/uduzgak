/** A proxy may end a request that stays without an answer for longer. */
const patience = 25_000
const kept = 500

/** Lets a page hear at once that something changed, so it does not have to ask all the time. */
export function createChanges() {
  // Starts higher after a restart, so a page that waited before reads everything again.
  let count = Date.now()
  const recent = []
  /** What happened up to here is not in the list any more. */
  let forgotten = count
  const waiting = new Set()

  return {
    note(change) {
      // Only the last move of a cursor counts, and many of them must not push out the rest.
      const before = change.action === 'here' ? recent.findIndex(({ action, file, user }) => action === 'here' && file === change.file && user === change.user) : -1
      if (before !== -1) {recent.splice(before, 1)}
      recent.push({ ...change, count: ++count })
      if (recent.length > kept) {forgotten = recent.shift().count}
      for (const look of waiting) {look()}
    },
    /** Answers as soon as something changed that "matters", which says what to read again. */
    wait(res, since, matters) {
      function found() {
        if (!Number.isSafeInteger(since) || since === count) {return}
        if (since < forgotten || since > count) {return 'tree'}
        const reasons = new Set(recent.flatMap(change => change.count > since ? [matters(change)] : []))
        return ['tree', 'file', 'here'].find(reason => reasons.has(reason))
      }
      return new Promise(resolve => {
        const timer = setTimeout(() => finish(), Number.isSafeInteger(since) ? patience : 0)
        function finish(changed) {
          clearTimeout(timer)
          waiting.delete(look)
          resolve({ count, changed })
        }
        function look() {
          const changed = found()
          if (changed) {finish(changed)}
        }
        waiting.add(look)
        res.once('close', () => finish())
        look()
      })
    },
    close() {
      // What waits is cut off with its connection.
      waiting.clear()
    },
  }
}
