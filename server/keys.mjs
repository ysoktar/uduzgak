import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseKey } from './passes.mjs'

/** How the server learned whose key it is: from a personal link, a folder password, codes that were compared, or only from the website. */
const ways = new Set(['link', 'password', 'code', 'name'])

/** Keys of the people this server knows, by username. From then on nobody else can use that name here. */
export function openKeys(file) {
  const known = new Map(existsSync(file) ? Object.entries(JSON.parse(readFileSync(file).toString())) : [])

  return {
    get: name => known.get(name),
    set(name, { key, via }) {
      known.set(name, { key, via })
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file + '.new', JSON.stringify(Object.fromEntries(known), null, 2) + '\n', { mode: 0o600 })
      renameSync(file + '.new', file)
    },
  }
}

export function isKnownKey(entry) {
  return Boolean(parseKey(entry?.key)) && ways.has(entry.via)
}
