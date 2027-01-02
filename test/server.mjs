import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openService } from '../accounts/service.mjs'
import { createKey, fromPassword, openKey, readGreeting, writeClaim, writePass } from '../shared/keys.mjs'

export const password = 'local test password'
/** Slow enough for a test. */
const cost = 16

export const openerOf = (username, secret = password) => fromPassword(username, secret, cost)

/** Asks a server to prove who it is, like the app does first. */
export async function greet(base, address = base) {
  const nonce = crypto.randomUUID()
  return readGreeting(await (await fetch(base + '/api/hello?nonce=' + nonce)).json(), { nonce, address })
}

function request(address, { body, headers = {} } = {}) {
  const raw = typeof body === 'string' || ArrayBuffer.isView(body)
  return fetch(address, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json', ...headers },
    body: body === undefined || raw ? body : JSON.stringify(body),
  })
}

/** A real account service on a temporary directory, with servers inside it, driven over HTTP like the browser does. */
export async function startService(options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'uduzgak-'))
  let service = await openService({ directory, demo: false, embed: true, ...options })
  const server = createServer((req, res) => {if (!service.handle(req, res)) {res.writeHead(404).end()}})
  await new Promise(resolve => {server.listen(0, '127.0.0.1', resolve)})
  const url = 'http://127.0.0.1:' + server.address().port
  const homes = new Map()
  const keys = new Map()

  /** A request to the account service. */
  function send(path, { cookie = '', headers = {}, body } = {}) {
    return request(url + '/api/' + path, { body, headers: { Cookie: cookie, 'X-Uduzgak': '1', Origin: url, ...headers } })
  }

  /** "form" can have a name and an email, and "key" is for someone who uses a key that is not the one of the account. */
  async function enter(action, { username, password: secret, ...form }) {
    const opener = await openerOf(username, secret)
    const created = action === 'register' ? await createKey(opener) : undefined
    const response = await send('account/' + action, { body: created ? { ...created.account, ...form } : { username, proof: opener.proof } })
    if (!response.ok) {throw new Error('Sign-in failed: ' + response.status)}
    const { locked } = await response.clone().json()
    return personOf(response, created?.identity ?? await openKey(locked, opener), created?.code)
  }

  async function personOf(response, identity, code) {
    const cookie = response.headers.get('set-cookie').split(';')[0]
    const { username } = identity
    keys.set(username, identity.key)
    const account = (path, body) => send(path, { cookie, body, headers: { 'X-Account': username } })
    const passFor = id => writePass(identity, '/servers/' + id, Date.now())
    const [own] = (await (await account('places')).json()).servers
    if (own) {homes.set(username, own.id)}

    /** A request to the server that the path is on, or to your own. */
    async function call(operation, path = username, body = undefined, headers = {}) {
      const id = homes.get(path.split('/')[0]) ?? homes.get(username)
      // The app sends the key of someone it adds.
      if (operation === 'people' && body?.person && body.access && !body.key) {body = { ...body, key: keys.get(body.person) }}
      return request(url + '/servers/' + id + '/api/' + operation + (operation.includes('?') ? '&' : '?') + 'path=' + encodeURIComponent(path),
        { body, headers: { Authorization: 'Bearer ' + await passFor(id), ...headers } })
    }
    const json = async (...args) => (await call(...args)).json()
    return {
      username, cookie, account, call, json, passFor, identity, code,
      status: async (...args) => (await call(...args)).status,
      upload: (path, name, bytes, operation = 'file') => call(operation, path, bytes, { 'X-Filename': encodeURIComponent(name) }),
      /** What this person sees when they connect to a folder of someone. */
      connect: async (owner, folder) => (await json('connect?folders=' + folder, owner)).folders[0],
      /** Offers a folder through your own server, and returns its ID. */
      async offer(folder) {
        const { needsId } = await json('share', username + '/' + folder, {})
        if (needsId) {
          const { id } = await (await account('folder-add', { server: homes.get(username) })).json()
          await call('share', username + '/' + folder, { id })
        }
        return (await json('server')).folders.find(entry => entry.name === folder).id
      },
    }
  }

  return {
    url, directory, send, enter, personOf, request, homes, keys,
    files: (username, ...path) => join(directory, 'servers', homes.get(username), 'files', ...path),
    async signUp(username, { server: hosts = true } = {}) {
      const person = await enter('register', { username, password })
      return hosts ? this.addServer(person) : person
    },
    async addServer(person, name) {
      const { id, code } = await (await person.account('server-add', { local: true })).json()
      const address = '/servers/' + id
      const { pass, body } = await writeClaim(person.identity, { address, greeting: await greet(url + address, address), id, code, name })
      await request(url + address + '/api/claim', { body, headers: { Authorization: 'Bearer ' + pass } })
      if (!homes.has(person.username)) {homes.set(person.username, id)}
      return person
    },
    async restart() {
      service.close()
      service = await openService({ directory, demo: false, embed: true, ...options })
    },
    async stop() {
      await new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections()
      })
      service.close()
      rmSync(directory, { recursive: true, force: true })
    },
  }
}
