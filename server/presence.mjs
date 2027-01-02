import { reject } from './http.mjs'

/** A page says every 20 seconds that it is still there. */
const lifetime = 45_000
const maxPages = 100

const isPlace = value => Number.isSafeInteger(value) && value >= 0

/** Who has a file open, and where they are in it. Only in memory, and gone when they leave. */
export function createPresence(moved) {
  const files = new Map()

  function remove(file, page) {
    const pages = files.get(file)
    const found = pages?.get(page)
    if (!found) {return}
    pages.delete(page)
    if (!pages.size) {files.delete(file)}
    moved(file, found.user)
  }

  const timer = setInterval(() => {
    for (const [file, pages] of files) {
      for (const [page, { seen }] of pages) {if (Date.now() - seen > lifetime) {remove(file, page)}}
    }
  }, 5000)
  timer.unref()

  return {
    /** In a text, "at" and "end" count characters in the version that "revision" names. In a list, "spot" is a task. */
    set(file, user, { page, gone, at, end, revision, spot }) {
      if (typeof page !== 'string' || !/^[\w-]{1,40}$/.test(page)) {reject(400, 'That page is not valid.')}
      const id = user + '/' + page
      if (gone) {
        remove(file, id)
        return
      }
      const cursor = at === undefined ? spot === undefined ? undefined : { spot } : { at, end, revision }
      if (spot !== undefined && (typeof spot !== 'string' || spot.length > 400)) {reject(400, 'That place is not valid.')}
      if (at !== undefined && !(isPlace(at) && isPlace(end) && typeof revision === 'string' && revision.length <= 64)) {reject(400, 'That place is not valid.')}
      const pages = files.get(file) ?? new Map()
      const before = pages.get(id)
      if (!before && pages.size >= maxPages) {return}
      files.set(file, pages)
      const same = before && JSON.stringify(before.cursor) === JSON.stringify(cursor)
      if (same) {
        before.seen = Date.now()
        return
      }
      // The last one in the list is the one that moved last.
      pages.delete(id)
      pages.set(id, { user, cursor, seen: Date.now() })
      moved(file, user)
    },
    /** One entry for each person, also when they have several pages open. */
    list(file) {
      const people = new Map()
      for (const { user, cursor } of files.get(file)?.values() ?? []) {people.set(user, cursor ?? people.get(user))}
      return [...people].map(([name, cursor]) => ({ name, ...cursor }))
    },
    close() {clearInterval(timer)},
  }
}
