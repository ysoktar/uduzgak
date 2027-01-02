import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openHost } from '../server/host.mjs'
import { localRequest, readJson, reject, respond, sendJson } from '../server/http.mjs'
import { parseKey, readSigned, signInstaller } from '../server/passes.mjs'
import { createLimiter } from '../server/passwords.mjs'
import { openAccounts } from './accounts.mjs'
import { readId } from '../shared/ids.mjs'
import { demoPassword, demoUsers } from '../shared/demo-users.mjs'
import { createKey, fromPassword, openKey, readGreeting, writeClaim } from '../shared/keys.mjs'
import { serverVersion } from '../shared/version.mjs'
import { addDemoFiles } from './demo.mjs'
import { openDirectory } from './directory.mjs'
import { openMail } from './mail.mjs'

function loadKey(path) {
  if (!existsSync(path)) {
    writeFileSync(path, generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  }
  return createPrivateKey(readFileSync(path))
}

/** Raise this after changing a table or the demo files. */
const dataVersion = 4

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
 * The account service: usernames with their public keys, and which server has which folder.
 * It can sign as nobody, so servers and people do not have to trust what it says.
 *
 * On your own computer it can also run servers inside itself, below /servers/<id>, so trying uduzgak
 * takes one command. Those are ordinary servers that know people only by their keys.
 */
export async function openService({
  directory = process.env.UDUZGAK_DIR || join(homedir(), '.uduzgak'),
  /** "public" lets everyone use the demo users, and puts their files back every day. Otherwise only this computer can. */
  demo = process.env.UDUZGAK_DEMO === 'public' ? 'public' : process.env.UDUZGAK_DEMO !== '0',
  /** Lets people on this computer keep files here, without starting a server first. */
  embed = demo === true,
  installer,
  /** Without it, the website sends no emails and does not ask for an address. */
  mail = openMail(process.env),
} = {}) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = openDatabase(join(directory, 'accounts.sqlite'))
  const accounts = openAccounts(db, { demo, embed, mail })
  const places = openDirectory(db)
  /** Signs new versions of the program for Windows, and nothing else. */
  const privateKey = loadKey(join(directory, 'pass-key.pem'))
  const updateKey = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' })
  const limitChecks = createLimiter(10)
  const limitInvitations = createLimiter(30)

  function openEmbedded(id) {
    const place = join(directory, 'servers', id)
    return openHost({ directory: join(place, 'files'), settings: join(place, 'settings', 'server.json'), updateKey })
  }
  const embedded = new Map(places.embedded().map(id => [id, openEmbedded(id)]))

  /** Like any other server it waits for its owner, who needs the code it returns. */
  function addEmbedded(user) {
    const id = places.addServer('', user)
    places.setAddress(id, '/servers/' + id, user)
    const host = openEmbedded(id)
    embedded.set(id, host)
    return { id, host }
  }

  function removeEmbedded(id, user) {
    places.removeServer(id, user)
    embedded.get(id)?.close()
    embedded.delete(id)
  }

  async function openDemoKey({ username }) {
    return openKey(accounts.lockedKey(username), await fromPassword(username, demoPassword))
  }

  async function startDemo() {
    const people = new Map((await Promise.all(demoUsers.map(openDemoKey))).map(identity => [identity.username, identity]))
    accounts.setDemoFolders(await addDemoFiles(async (username, name) => {
      const { id, host } = addEmbedded(username)
      const address = '/servers/' + id
      const greeting = await readGreeting(host.greet('demo'), { nonce: 'demo', address })
      const { pass, body } = await writeClaim(people.get(username), { address, greeting, id, code: host.code, name })
      host.claim(pass, body)
      for (const { key, username: other } of people.values()) {if (other !== username) {host.keys.set(other, { key, via: 'code' })}}
      return { ...host.files, addFolderId: () => places.addFolder(id, username) }
    }))
  }

  /** Deletes what visitors wrote, and nothing of anyone else. */
  async function restartDemo() {
    for (const { username } of demoUsers) {
      for (const { id } of places.places([], username).servers) {
        removeEmbedded(id, username)
        rmSync(join(directory, 'servers', id), { recursive: true, force: true })
      }
    }
    await startDemo()
  }

  const open = demo === 'public'
  if (demo && !accounts.hasDemoUsers()) {
    for (const { username, name } of demoUsers) {accounts.addDemoUser((await createKey(await fromPassword(username, demoPassword))).account, name)}
    await startDemo()
  } else if (open) {await restartDemo()}
  const daily = open ? setInterval(() => {
    restartDemo().catch((/** @type {unknown} */ error) => process.stderr.write('The demo could not start again: ' + String(error) + '\n'))
  }, 24 * 60 * 60_000).unref() : undefined
  db.exec('PRAGMA user_version=' + dataVersion)

  const views = {
    places: ({ query, user }) => places.places((query.get('folders') ?? '').split(',').slice(0, 200), user),
    people: ({ query }) => ({ people: accounts.people((query.get('names') ?? '').split(',').slice(0, 200)) }),
    async reachable({ query, user }) {
      limitChecks(user)
      return { reachable: await places.reachable(query.get('server'), user) }
    },
  }
  const actions = {
    'server-add'({ req, user, input }) {
      if (!input.local) {
        if (!parseKey(input.key)) {reject(400, 'That is not a server.')}
        return { id: places.addServer(places.readAddress(input.address), user, input.key) }
      }
      if (!embed || !localRequest(req)) {reject(403, 'Files can only be kept here on the computer that runs uduzgak.')}
      const { id, host } = addEmbedded(user)
      return { id, code: host.code }
    },
    'server-address'({ user, input }) {
      if (embedded.has(input.id)) {reject(409, 'This server runs together with the app, so its address is fixed.')}
      if (input.key !== undefined && !parseKey(input.key)) {reject(400, 'That is not a server.')}
      places.setAddress(input.id, places.readAddress(input.address), user, input.key)
      return {}
    },
    'server-remove'({ user, input }) {
      removeEmbedded(input.id, user)
      return {}
    },
    'folder-add': ({ user, input }) => ({ id: places.addFolder(input.server, user) }),
    invite({ user, input }) {
      limitInvitations(user)
      const [{ username }] = accounts.people([input.person]).concat({})
      if (username && places.invite(input.folder, username, user)) {accounts.tellInvited(username, user)}
      return {}
    },
    'invite-back'({ user, input }) {
      if (typeof input.person === 'string') {places.takeBack(input.folder, input.person, user)}
      return {}
    },
    'invite-end'({ user, input }) {
      places.endInvitation(readId(input.folder) ?? '', user)
      return {}
    },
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
        // Servers fetch this once, to recognize new versions of the program for Windows.
        if (name === 'key') {return sendJson(res, { key: updateKey })}
        if (name === 'installer' && installer) {return sendJson(res, { installer: signInstaller(privateKey, { ...installer, needs: serverVersion }) })}
        // A server at home gets a new address now and then, also while its owner is away.
        if (name === 'address' && req.method === 'POST') {
          places.moveServer(readSigned('address', (await readJson(req, 4096)).statement))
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
