import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { readBody } from '../server/http.mjs'
import { readSettings, setupLink, startServer } from '../server/start.mjs'
import { problemPage, removedPage, removePage, statusPage, updatingPage } from './page.mjs'
import { openUpdates } from './update.mjs'

const describe = error => error instanceof Error ? error.stack : String(error)
const wait = time => new Promise(resolve => {setTimeout(resolve, time)})

const paths = base => ({
  files: join(base, 'files'), settings: join(base, 'settings', 'server.json'),
  own: join(base, 'settings', 'address.json'), control: join(base, 'settings', 'control.json'), skipped: join(base, 'settings', 'skipped.json'),
})

/** An update that did not start here is not tried again by itself. */
export function skipUpdate(base, version) {
  writeFileSync(paths(base).skipped, JSON.stringify({ version }))
}

/** The server that runs already, if there is one. */
export async function findRunning(base) {
  try {
    const { url } = JSON.parse(readFileSync(paths(base).control).toString())
    const response = await fetch(url + 'version', { signal: AbortSignal.timeout(3000) })
    return response.ok ? { url, version: await response.text() } : undefined
  } catch {return undefined}
}

export async function quitRunning(base) {
  const running = await findRunning(base)
  if (!running) {return}
  await fetch(running.url + 'quit', { method: 'POST' }).catch(() => undefined)
  for (let tries = 0; tries < 50 && await findRunning(base); tries++) {await wait(200)}
}

/**
 * A file server with a page of its own, for someone who never sees a terminal.
 * The page only answers on this computer, and only to who knows its secret address: it can show the key.
 */
export async function openProgram({ base, app, version, port = 4180, prepare, tunnel, update, remove, ended, log }) {
  const at = paths(base)
  mkdirSync(join(base, 'settings'), { recursive: true })
  let own = readSettings(at.own)
  let server
  let address
  let problem
  let lost = false
  let closeTunnel
  let closing = false
  let updates

  async function openServer() {
    const options = { app, files: at.files, settings: at.settings, hostname: '127.0.0.1', waiting: () => {problem = 'app'} }
    try {server = await startServer({ ...options, port })}
    catch (error) {
      if (error.code !== 'EADDRINUSE') {throw error}
      server = await startServer({ ...options, port: 0 })
    }
    problem = undefined
  }

  /** Tells the accounts where this server is now, so the app finds it. */
  async function report() {
    const now = address
    while (!closing && now && now === address && server.host.claimed) {
      try {
        const response = await fetch(app + '/api/address', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statement: server.host.signAddress(now) }),
        })
        if (response.ok) {return}
        if (response.status === 401 || response.status === 404) {
          lost = true
          return
        }
      } catch { /* Try again below. */ }
      await wait(5000)
    }
  }

  function connect() {
    closeTunnel?.()
    address = undefined
    if (closing) {return}
    closeTunnel = tunnel({
      port: server.port, own,
      opened(found) {
        address = found
        problem = undefined
        server.host.setAddress(found)
        void report()
      },
      closed() {
        address = undefined
        problem = 'tunnel'
      },
    })
  }

  async function begin() {
    for (;;) {
      try {
        await prepare()
        break
      } catch (error) {
        log(error.message)
        problem = 'download'
        await wait(5000)
      }
    }
    problem = undefined
    await openServer()
    if (closing) {return}
    connect()
    updates = openUpdates({
      ...update, app, version, log, publicKey: () => server.host.updateKey, lastUsed: () => server.lastUsed, skipped: () => readSettings(at.skipped)?.version,
    })
  }

  function state() {
    const { code, claimed } = server?.host ?? {}
    return {
      app, address, files: at.files, own, update: updates?.state, problem, version, lost, port: server?.port ?? port,
      owner: claimed?.owner, link: code && address && setupLink(app, code, address),
    }
  }

  function close() {
    closing = true
    updates?.close()
    closeTunnel?.()
    server?.close()
    page.close()
    page.closeAllConnections()
    rmSync(at.control, { force: true })
    ended()
  }

  const actions = {
    /** Without an address it goes back to the free one. */
    own(form) {
      const typed = form.get('address')?.trim()
      const token = form.get('token')?.trim()
      if (typed) {
        let url
        try {url = new URL(/^https?:\/\//i.test(typed) ? typed : 'https://' + typed)} catch { /* Said below. */ }
        if (!url || !url.hostname.includes('.')) {return problemPage('That is not an address. Use one like files.example.com.')}
        if (!/^[\w+/=-]{40,}$/.test(token ?? '')) {return problemPage('That is not a token. Copy the long text that starts with “ey” from Cloudflare.')}
        own = { address: 'https://' + url.host, token }
        writeFileSync(at.own, JSON.stringify(own), { mode: 0o600 })
      } else {
        own = undefined
        rmSync(at.own, { force: true })
      }
      connect()
    },
    update() {
      void updates.now()
      return updatingPage()
    },
    /** Forgets the account. The files stay, and the next owner needs the new key. */
    async again() {
      if (!lost) {return}
      server.close()
      rmSync(at.settings, { force: true })
      await openServer()
      lost = false
      connect()
    },
  }

  async function answer(req, res) {
    const name = req.url.slice(secret.length)
    if (!req.url.startsWith(secret)) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
    if (name === 'version') {
      res.end(version)
      return
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    if (req.method !== 'POST') {
      res.end(name === 'remove' ? removePage(state()) : statusPage(state()))
      return
    }
    if (name === 'quit') {
      res.end(() => setImmediate(close))
      return
    }
    if (name === 'remove') {
      res.end(removedPage(state()), () => setImmediate(() => {
        close()
        remove()
      }))
      return
    }
    const form = new URLSearchParams((await readBody(req, 10_000)).toString())
    const message = Object.hasOwn(actions, name) && updates ? await actions[name](form) : undefined
    if (message) {res.writeHead(name === 'update' ? 200 : 400).end(message)}
    else {res.writeHead(303, { Location: './' }).end()}
  }

  const secret = '/' + randomBytes(24).toString('base64url') + '/'
  const page = createServer((req, res) => {
    answer(req, res).catch((/** @type {unknown} */ error) => {
      log(describe(error))
      res.writeHead(500).end()
    })
  })
  await new Promise(resolve => {page.listen(0, '127.0.0.1', resolve)})
  const url = 'http://127.0.0.1:' + page.address().port + secret
  writeFileSync(at.control, JSON.stringify({ url }), { mode: 0o600 })
  begin().catch((/** @type {unknown} */ error) => log(describe(error)))
  return { url, close }
}
