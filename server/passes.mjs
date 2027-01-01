import { sign, verify } from 'node:crypto'

const lifetime = 10 * 60_000
const clockError = 60_000

function write(privateKey, content) {
  const body = Buffer.from(JSON.stringify(content)).toString('base64url')
  return body + '.' + sign(null, Buffer.from(body), privateKey).toString('base64url')
}

function read(publicKey, text) {
  const [body, signature, ...rest] = typeof text === 'string' ? text.split('.') : []
  if (!signature || rest.length || !verify(null, Buffer.from(body), publicKey, Buffer.from(signature, 'base64url'))) {return {}}
  return JSON.parse(Buffer.from(body, 'base64url').toString())
}

/** Says who someone is to one server, for a few minutes. Another server refuses it. */
export function signPass(privateKey, { user, server }) {
  return write(privateKey, { user, server, expires: Date.now() + lifetime })
}

export function readPass(publicKey, pass) {
  const { user, server, expires } = read(publicKey, pass)
  return expires + clockError > Date.now() ? { user, server } : undefined
}

/** A server keeps this to tell the account service its new address, and can do nothing else with it. */
export function signServer(privateKey, server) {
  return write(privateKey, { addressOf: server })
}

export function readServer(publicKey, token) {
  return read(publicKey, token).addressOf
}

/** What the website offers as the server for Windows. "needs" is the oldest server the app works with. */
export function signInstaller(privateKey, { version, sum, needs }) {
  return write(privateKey, { installer: version, sum, needs })
}

export function readInstaller(publicKey, text) {
  const { installer, sum, needs } = read(publicKey, text)
  return installer ? { version: installer, sum, needs } : undefined
}
