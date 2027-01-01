import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openHost } from '../server/host.mjs'
import { localRequest, readJson, reject, respond, sendJson } from '../server/http.mjs'
import { readServer, signInstaller, signPass, signServer } from '../server/passes.mjs'
import { createLimiter } from '../server/passwords.mjs'
import { openAccounts } from './accounts.mjs'
import { serverVersion } from '../shared/version.mjs'
import { demoUsers } from '../shared/demo-users.mjs'
import { addDemoFiles } from './demo.mjs'
import { openDirectory } from './directory.mjs'

function loadKey(path) {
  if (!existsSync(path)) {
    writeFileSync(path, generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  }
  return createPrivateKey(readFileSync(path))
}

/** Raise this after changing a table or the demo files. */
const dataVersion = 3

/**
 * uduzgak has no real users yet, so another version of the accounts is deleted instead of converted.
 * Files on servers stay. This has to become a conversion before people rely on their accounts.
 */
function openDatabase(path) {
  const db = new DatabaseSync(path)
  if (db.prepare('PRAGMA user_version').get().user_version === dataVersion) {return db}
  db.close()
  rmSync(path)
  return new DatabaseSync(path)
}

/**
 * The account service: who people are, and which server has which folder.
 *
 * On your own computer it can also run servers inside itself, below /servers/<id>, so trying uduzgak
 * takes one command. Those are ordinary servers that know people only by their passes.
 */
export function openService({
  directory = process.env.UDUZGAK_DIR || join(homedir(), '.uduzgak'),
  /** "public" lets everyone use the demo users, and puts their files back every day. Otherwise only this computer can. */
  demo = process.env.UDUZGAK_DEMO === 'public' ? 'public' : process.env.UDUZGAK_DEMO !== '0',
  /** Lets people on this computer keep files here, without starting a server first. */
  embed = demo === true,
  installer,
} = {}) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = openDatabase(join(directory, 'accounts.sqlite'))
  const accounts = openAccounts(db, { demo, embed })
  const places = openDirectory(db)
  const privateKey = loadKey(join(directory, 'pass-key.pem'))
  const publicKey = createPublicKey(privateKey)
  const key = publicKey.export({ type: 'spki', format: 'pem' })
  const limitChecks = createLimiter(10)

  function openEmbedded(id) {
    const place = join(directory, 'servers', id)
    return openHost({ directory: join(place, 'files'), settings: join(place, 'settings', 'server.json'), key })
  }
  const embedded = new Map(places.embedded().map(id => [id, openEmbedded(id)]))

  function addEmbedded(user, name) {
    const id = places.addServer('', user)
    places.setAddress(id, '/servers/' + id, user)
    const host = openEmbedded(id)
    host.claim({ server: id, user, name })
    embedded.set(id, host)
    return { id, host }
  }

  function removeEmbedded(id, user) {
    places.removeServer(id, user)
    embedded.get(id)?.close()
    embedded.delete(id)
  }

  function startDemo() {
    accounts.setDemoFolders(addDemoFiles((username, name) => {
      const { id, host } = addEmbedded(username, name)
      return { ...host.files, addFolderId: () => places.addFolder(id, username) }
    }))
  }

  /** Deletes what visitors wrote, and nothing of anyone else. */
  function restartDemo() {
    for (const { username } of demoUsers) {
      for (const { id } of places.places([], username).servers) {
        removeEmbedded(id, username)
        rmSync(join(directory, 'servers', id), { recursive: true, force: true })
      }
    }
    startDemo()
  }

  const open = demo === 'public'
  if (demo && !accounts.hasDemoUsers()) {
    accounts.addDemoUsers()
    startDemo()
  } else if (open) {restartDemo()}
  const daily = open ? setInterval(restartDemo, 24 * 60 * 60_000).unref() : undefined
  db.exec('PRAGMA user_version=' + dataVersion)

  const views = {
    places: ({ query, user }) => places.places((query.get('folders') ?? '').split(',').slice(0, 200), user),
    pass({ query, user }) {
      const server = query.get('server')
      if (!places.hasServer(server)) {reject(404, 'This server is no longer connected to an account.')}
      return { pass: signPass(privateKey, { user, server }) }
    },
    user({ query }) {
      const name = query.get('name')
      return { username: accounts.findUser(name) ?? reject(404, 'No account is called “' + name + '”. Ask them for their exact username.') }
    },
    async reachable({ query, user }) {
      limitChecks(user)
      return { reachable: await places.reachable(query.get('server'), user) }
    },
  }
  const actions = {
    'server-add'({ req, user, input }) {
      if (!input.local) {
        const id = places.addServer(places.readAddress(input.address), user)
        return { id, token: signServer(privateKey, id) }
      }
      if (!embed || !localRequest(req)) {reject(403, 'Files can only be kept here on the computer that runs uduzgak.')}
      return { id: addEmbedded(user, typeof input.name === 'string' ? input.name : 'My files').id }
    },
    'server-address'({ user, input }) {
      if (embedded.has(input.id)) {reject(409, 'This server runs together with the app, so its address is fixed.')}
      places.setAddress(input.id, places.readAddress(input.address), user)
      return {}
    },
    'server-remove'({ user, input }) {
      removeEmbedded(input.id, user)
      return {}
    },
    'folder-add': ({ user, input }) => ({ id: places.addFolder(input.server, user) }),
    'folder-move'({ user, input }) {
      places.moveFolder(input.id, input.server, user)
      return {}
    },
  }

  return {
    close() {
      clearInterval(daily)
      for (const host of embedded.values()) {host.close()}
      db.close()
    },
    /** Answers everything below /api/ and /servers/. Returns false for other addresses. */
    handle(req, res) {
      const [, id, rest] = /^\/servers\/([\w-]+)(\/.*)$/.exec(req.url) ?? []
      // Anyone can be a demo user, so they must not get a place to put files for the whole internet.
      if (open && id && req.headers['content-type'] === 'application/octet-stream') {
        return respond(res, () => reject(403, 'The demo does not take uploads. Create an account to add files.'))
      }
      if (id && embedded.has(id)) {return embedded.get(id).handle(req, res, rest)}
      if (installer && req.url.split('?')[0] === '/uduzgak-server.exe') {
        installer.send(req, res)
        return true
      }
      if (!id && !req.url.startsWith('/api/')) {return false}
      return respond(res, async () => {
        const { pathname, searchParams: query } = new URL(req.url, 'http://localhost')
        const [name, action, ...more] = pathname.slice('/api/'.length).split('/')
        if (id || more.length || (action && name !== 'account')) {reject(404, 'Unknown request.')}
        if (!['GET', 'POST'].includes(req.method)) {reject(405, 'Unknown request.')}
        if (name === 'account') {return accounts.handle(req, res, action)}
        // Servers fetch this once, to recognize the passes signed here.
        if (name === 'key') {return sendJson(res, { key })}
        if (name === 'installer' && installer) {return sendJson(res, { installer: signInstaller(privateKey, { ...installer, needs: serverVersion }) })}
        // A server at home gets a new address now and then, also while its owner is away.
        if (name === 'address' && req.method === 'POST') {
          const { token, address } = await readJson(req, 4096)
          places.moveServer(readServer(publicKey, token) ?? reject(401, 'That is not from a server.'), places.readAddress(address))
          return sendJson(res, {})
        }
        const user = accounts.identify(req)
        const operations = req.method === 'POST' ? actions : views
        if (!Object.hasOwn(operations, name)) {reject(404, 'Unknown request.')}
        if (open && name.startsWith('server-') && accounts.isDemo(user)) {reject(403, 'The demo users cannot change servers. Create an account to connect yours.')}
        const input = req.method === 'POST' ? await readJson(req, 4096) : undefined
        return sendJson(res, await operations[name]({ req, query, user, input }))
      })
    },
  }
}
