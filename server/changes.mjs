/** A proxy may end a request that stays without an answer for longer. */
const patience = 25_000
const kept = 500

/** Lets a page hear at once that something changed, so it does not have to ask all the time. */
export function createChanges() {
  // Starts higher after a restart, so a page that waited before reads everything again.
  let count = Date.now()
  const recent = []
  const waiting = new Set()

  return {
    note(change) {
      recent.push({ ...change, count: ++count })
      if (recent.length > kept) {recent.shift()}
      for (const look of waiting) {look()}
    },
    /** Answers as soon as something changed that "matters", which says what to read again. */
    wait(res, since, matters) {
      function found() {
        if (!Number.isSafeInteger(since) || since === count) {return}
        if (since < (recent[0]?.count ?? count + 1) - 1 || since > count) {return 'tree'}
        const reasons = new Set(recent.flatMap(change => change.count > since ? [matters(change)] : []))
        return ['tree', 'file'].find(reason => reasons.has(reason))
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
