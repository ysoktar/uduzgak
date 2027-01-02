import { createHmac, createPublicKey, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { portableName } from '../shared/file-kinds.mjs'
import { newKey, validUsername } from '../shared/ids.mjs'
import { serverVersion } from '../shared/version.mjs'
import { openFiles } from './files.mjs'
import { readJson, reject, respond, sendJson } from './http.mjs'
import { openKeys } from './keys.mjs'
import { newKeyPair, readPass, readSigned, writeSigned } from './passes.mjs'

function readClaimed(settings) {
  const saved = existsSync(settings) ? JSON.parse(readFileSync(settings).toString()) : undefined
  return saved?.deed ? saved : undefined
}

/**
 * One server: the root folder of its owner, and the folders they offer to others.
 * It knows people by their keys, and asks nobody else who someone is.
 *
 * "settings" is a file with what it got when someone claimed it. The keys of people are next to it.
 * "app" is the address of the web app, the only page that may read answers.
 * "updateKey" is the key of the website, which signs new versions of the program for Windows.
 */
export function openHost({ directory, settings, app, updateKey }) {
  let claimed = readClaimed(settings)
  const own = claimed?.own ?? newKeyPair()
  /** Only someone who can see what the server prints has it, so nobody else can claim the server. */
  const code = newKey()
  const keys = openKeys(join(dirname(settings), 'people-keys.json'))
  let files = claimed && openFiles(directory, claimed, keys)

  function save(next) {
    claimed = next
    mkdirSync(dirname(settings), { recursive: true })
    writeFileSync(settings + '.new', JSON.stringify(claimed, null, 2) + '\n', { mode: 0o600 })
    renameSync(settings + '.new', settings)
  }

  /** The pass says who and where, the proof that they saw the code, and the deed tells everyone else whose server this is. */
  function claim(text, { proof, deed: signed, name }) {
    const pass = readPass(text) ?? reject(401, 'You are signed out.')
    const { user, key, address } = pass
    if (claimed && user !== claimed.owner) {reject(409, 'This server already belongs to ' + claimed.owner + '.')}
    const expected = createHmac('sha256', code).update(text).digest()
    const given = Buffer.from(typeof proof === 'string' ? proof : '', 'base64url')
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      reject(403, 'That is not the key of this server. It makes a new one each time it starts, so use the last one it showed.')
    }
    const deed = readSigned('deed', signed)
    if (!validUsername(user) || typeof address !== 'string' || deed?.key !== key || deed.serverKey !== own.key || deed.owner !== user || typeof deed.server !== 'string') {
      reject(400, 'This server could not read that. Is the app newer than the server?')
    }
    if (claimed && address !== claimed.address) {reject(409, 'This server is at ' + claimed.address + '. Connect it there.')}
    const before = claimed?.id
    save({ id: deed.server, owner: user, ownerKey: key, address, movedAt: 0, deed: signed, own, app, updateKey: claimed?.updateKey ?? updateKey })
    if (before === deed.server) {return}
    files?.close()
    files = openFiles(directory, claimed, keys)
    files.served.create(portableName(typeof name === 'string' && name.trim() ? name : 'My files'))
  }

  /** The owner says where the server is from now on. Nobody can send it an older message again. */
  function move(text) {
    const said = readSigned('address', text)
    if (!claimed || said?.key !== claimed.ownerKey || said.server !== claimed.id || typeof said.address !== 'string' || !(said.at > claimed.movedAt)) {
      reject(403, 'Only the owner can change where this server is.')
    }
    save({ ...claimed, address: said.address, movedAt: said.at })
  }

  function greet(nonce) {
    if (!nonce || nonce.length > 100) {return { uduzgak: serverVersion }}
    return { uduzgak: serverVersion, deed: claimed?.deed, greeting: writeSigned(own, 'hello', { nonce, address: claimed?.address, now: Date.now() }) }
  }

  /** "known" has the key that this server remembers, "new" has a name it never met, and "other" has the wrong key for a name. */
  function recognize({ user, key }) {
    const remembered = user === claimed.owner ? claimed.ownerKey : keys.get(user)?.key
    return remembered === undefined ? 'new' : remembered === key ? 'known' : 'other'
  }

  function allowApp(req, res) {
    if (!app || req.headers.origin !== app) {return}
    res.setHeader('Access-Control-Allow-Origin', app)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Filename')
    res.setHeader('Access-Control-Max-Age', '600')
  }

  return {
    code, claim, greet, keys,
    get claimed() {return claimed},
    get updateKey() {return createPublicKey(claimed?.updateKey ?? updateKey)},
    get files() {return files},
    /** For a server that knows its own address. */
    setAddress(address) {if (claimed && claimed.address !== address) {save({ ...claimed, address })}},
    /** Says to the accounts where it is, in a way that nobody else can. */
    signAddress: address => writeSigned(own, 'address', { server: claimed.id, address, at: Date.now() }),
    close() {files?.close()},
    handle(req, res, url) {
      allowApp(req, res)
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end()
        return
      }
      return respond(res, async () => {
        const { pathname, searchParams: query } = new URL(url, 'http://localhost')
        if (!pathname.startsWith('/api/')) {reject(404, 'This is an uduzgak server. Open the app to use it.')}
        if (!['GET', 'POST'].includes(req.method)) {reject(405, 'Unknown request.')}
        const name = pathname.slice('/api/'.length)
        if (name === 'hello') {return sendJson(res, greet(query.get('nonce')))}
        const text = req.headers.authorization?.replace(/^Bearer /, '')
        if (name === 'claim' && req.method === 'POST') {
          const input = await readJson(req, 4096)
          claim(text, input)
          return sendJson(res, {})
        }
        if (name === 'address' && req.method === 'POST') {
          move((await readJson(req, 4096)).statement)
          return sendJson(res, {})
        }
        if (!claimed) {reject(401, 'This server is not set up yet. Connect it with the key it shows.')}
        const pass = readPass(text, claimed.address)
        if (!pass || !validUsername(pass.user)) {reject(401, 'You are signed out.')}
        return files.handle(req, res, { name, query, user: pass.user, key: pass.key, standing: recognize(pass) })
      })
    },
  }
}
