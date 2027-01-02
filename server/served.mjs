import { kindOf, splitName, validName } from '../shared/file-kinds.mjs'
import { reject } from './http.mjs'

const refreshAfter = 1000

/** How the file names a folder: by its place in the root folder, for example "Work/Robot project". */
export function placeOf(path) {
  return path.slice(1).join('/')
}

function isIn(name, folder) {
  return name === folder || name.startsWith(folder + '/')
}

/**
 * The .server file in the owner's root folder: which folders this server offers, by ID.
 * They can be anywhere in the root folder, also inside each other.
 * An entry stays when a folder is not offered, so its ID still works when it is offered again.
 */
export function openServed(disk, owner, id) {
  let state
  let scanned = -Infinity

  function fileName() {
    return disk.entries([owner]).find(entry => entry.kind === 'server')?.name
  }

  function load(name) {
    try {
      const { id: server, folders } = JSON.parse(disk.read([owner, name]).toString())
      if (!Array.isArray(folders) || !folders.every(entry => typeof entry?.id === 'string' && typeof entry.name === 'string' &&
        entry.name.split('/').every(validName))) {
        throw new Error('Expected a list of folders, each with an id and a name')
      }
      return { name, folders, id: server }
    } catch (error) {
      process.stderr.write('Nothing is served until fixed: ' + name + ' (' + error.message + ')\n')
      return { name, folders: [], invalid: true }
    }
  }

  function current() {
    if (!state || performance.now() - scanned >= refreshAfter) {
      const name = fileName()
      state = name ? load(name) : { folders: [] }
      scanned = performance.now()
    }
    return state
  }

  function save(folders) {
    if (current().invalid) {reject(409, 'The .server file has a mistake in it. Correct it on the server first.')}
    // It may have been renamed a moment ago.
    disk.write([owner, fileName() ?? 'My files.server'], JSON.stringify({ id, folders }, null, 2) + '\n')
    scanned = -Infinity
  }

  function entryOf(name) {
    return current().folders.find(entry => entry.name === name)
  }

  function isThere(name) {
    return disk.kind([owner, ...name.split('/')]) === 'folder'
  }

  function change(name, changes) {
    save(current().folders.map(entry => entry.name === name ? { ...entry, ...changes } : entry))
  }

  return {
    entryOf, change,
    create(name) {
      const before = fileName()
      if (before && current().id === id) {return}
      // A file from before the server was connected anew has IDs that no longer lead anywhere.
      if (before) {disk.trash([owner, before])}
      disk.create([owner, name + '.server'], JSON.stringify({ id, folders: [] }, null, 2) + '\n')
      scanned = -Infinity
    },
    /** A folder that is offered right now. Everything else is closed to everyone but the owner. */
    offers(name) {
      const entry = entryOf(name)
      return Boolean(entry) && entry.off !== true
    },
    find(folder) {
      return current().folders.find(entry => entry.id === folder && entry.off !== true)
    },
    /** "settings" holds the password line, its access and the personal links of a folder that comes from another server. */
    offer(name, folder, settings = {}) {
      const other = current().folders.find(entry => entry.id === folder && entry.name !== name)
      // Someone renamed the folder on the disk, and now says which one it is.
      if (other && !isThere(other.name)) {
        this.renamed(other.name, name)
        change(name, { off: undefined })
      } else if (other) {reject(409, 'Another folder has this ID.')}
      else if (entryOf(name)) {change(name, { ...settings, id: folder, off: undefined })}
      else {save([...current().folders, { id: folder, name, ...settings }])}
    },
    /** Without its password and links, so a folder that takes this name later cannot be joined by surprise. */
    withdraw(name) {
      if (entryOf(name)) {change(name, { off: true, password: undefined, gives: undefined, links: undefined })}
    },
    /** Forgets a folder and those inside it, and returns them for "restore". */
    remove(name) {
      const removed = current().folders.filter(entry => isIn(entry.name, name))
      if (removed.length) {save(current().folders.filter(entry => !removed.includes(entry)))}
      return removed
    },
    restore(entries) {
      if (entries.length) {save([...current().folders.filter(entry => !entries.some(({ id: other, name }) => other === entry.id || name === entry.name)), ...entries])}
    },
    renamed(from, to) {
      const { folders } = current()
      if (!folders.some(entry => isIn(entry.name, from))) {return}
      save(folders.filter(entry => isIn(entry.name, from) || !isIn(entry.name, to))
        .map(entry => isIn(entry.name, from) ? { ...entry, name: to + entry.name.slice(from.length) } : entry))
    },
    describe() {
      const { name, folders, invalid } = current()
      return {
        id, invalid, name: name && splitName(name).stem,
        folders: folders.filter(entry => entry.off !== true)
          .map(entry => ({ name: entry.name, id: entry.id, password: Boolean(entry.password), missing: !isThere(entry.name) })),
      }
    },
  }
}

export function isServerFile(path) {
  return kindOf(path.at(-1)) === 'server'
}
