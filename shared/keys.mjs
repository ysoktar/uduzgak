import { hmac } from '@noble/hashes/hmac.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { lettersOf, newKey, readKey } from './ids.mjs'

/**
 * What only the person themselves can do. It runs in their browser, never on the website or a server.
 *
 * Everyone has a pair of keys. The public one is known by servers, the secret one signs what they send.
 * The website keeps the secret key for them, locked with their password, and cannot open it.
 */

const pair = { name: 'ECDSA', namedCurve: 'P-256' }
const signing = { name: 'ECDSA', hash: 'SHA-256' }
const { subtle } = globalThis.crypto
const bytesOf = text => new TextEncoder().encode(text)

function encode(bytes) {
  return btoa(Array.from(new Uint8Array(bytes), byte => String.fromCodePoint(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function decode(text) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), letter => letter.codePointAt(0))
}

/** A short form of a public key, which two people can compare. */
export function codeOf(key) {
  return lettersOf(sha256(bytesOf(key)).slice(0, 25)).match(/.{5}/g).join('-')
}

/** Two values that say nothing about each other: one proves to the website who this is, the other opens the lock and stays here. */
async function split(secret, username, purpose) {
  const base = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey'])
  const made = name => ({ name: 'HKDF', hash: 'SHA-256', salt: bytesOf(username), info: bytesOf('uduzgak ' + purpose + ' ' + name) })
  const [proof, lock] = await Promise.all([
    subtle.deriveBits(made('proof'), base, 256),
    subtle.deriveKey(made('lock'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  ])
  return { proof: encode(proof), lock, username }
}

export function readUsername(text) {
  return text.trim().toLowerCase()
}

/** Slow on purpose, so passwords are expensive to guess. Everyone knows the password of the demo users, so there it makes no sense. */
export async function fromPassword(name, password, cost = 2 ** 17) {
  const username = readUsername(name)
  const secret = await scryptAsync(bytesOf(password.normalize('NFKC')), bytesOf('uduzgak ' + username), {
    N: username.startsWith('demo-') ? 2 ** 10 : cost, r: 8, p: 1, dkLen: 32,
  })
  return split(secret, username, 'password')
}

/** Nobody can guess a recovery code, so it needs no slowing down. */
export function fromRecovery(name, code) {
  return split(bytesOf(readKey(code)), readUsername(name), 'recovery')
}

async function seal(content, { lock, username }) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytesOf(username) }, lock, bytesOf(content))
  return encode([...iv, ...new Uint8Array(sealed)])
}

async function unseal(text, { lock, username }) {
  const bytes = decode(text)
  return new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: bytesOf(username) }, lock, bytes.slice(12)))
}

/** The key as it is used from now on. Nothing can read it out again, not even this page. */
async function identityOf(username, content) {
  const { key, secret } = JSON.parse(content)
  return { username, key, signer: await subtle.importKey('pkcs8', decode(secret), pair, false, ['sign']) }
}

/** A new key, and what the website gets to keep. The recovery code is a second way to open the same key. */
export async function createKey(password) {
  const { publicKey, privateKey } = await subtle.generateKey(pair, true, ['sign', 'verify'])
  const key = encode(await subtle.exportKey('spki', publicKey))
  const content = JSON.stringify({ key, secret: encode(await subtle.exportKey('pkcs8', privateKey)) })
  const code = newKey()
  const recovery = await fromRecovery(password.username, code)
  return {
    code, identity: await identityOf(password.username, content),
    account: {
      username: password.username, key, proof: password.proof, locked: await seal(content, password),
      recovery: { proof: recovery.proof, locked: await seal(content, recovery) },
    },
  }
}

export async function openKey(locked, by) {
  return identityOf(by.username, await unseal(locked, by))
}

/** The same key behind another password or recovery code. */
export async function lockAgain(locked, by, next) {
  return { proof: next.proof, locked: await seal(await unseal(locked, by), next) }
}

/** A statement that everyone can check. It has the key of who made it, so whoever reads it has to know that key. */
export async function write({ key, signer }, kind, content) {
  const body = encode(bytesOf(JSON.stringify({ ...content, kind, key })))
  return body + '.' + encode(await subtle.sign(signing, signer, bytesOf(body)))
}

export async function readSigned(kind, text) {
  try {
    const [body, signature] = text.split('.')
    const content = JSON.parse(new TextDecoder().decode(decode(body)))
    const key = await subtle.importKey('spki', decode(content.key), pair, false, ['verify'])
    return content.kind === kind && await subtle.verify(signing, key, decode(signature), bytesOf(body)) ? content : undefined
  } catch {return undefined}
}

const passLifetime = 10 * 60_000

/**
 * Checks the greeting of a server: that it has the key it names, that it knows itself by the address we use,
 * and whose it is. Without the address, a wrong server could pass on the greeting of the right one.
 */
export async function readGreeting({ greeting, deed }, { nonce, address }) {
  const said = await readSigned('hello', greeting)
  if (said?.nonce !== nonce) {return undefined}
  if (!deed) {return { key: said.key, now: said.now }}
  const owned = await readSigned('deed', deed)
  if (owned?.serverKey !== said.key || said.address !== address) {return undefined}
  return { key: said.key, now: said.now, id: owned.server, owner: owned.owner, ownerKey: owned.key }
}

/** Tells one server who you are, for a few minutes. Another one refuses it. "now" is the time on that server. */
export function writePass(identity, address, now) {
  return write(identity, 'pass', { user: identity.username, address, expires: now + passLifetime })
}

/** What makes you the owner of a server: its code, which only someone at the server can see, and your signature that it is yours. */
export async function writeClaim(identity, { address, greeting, id, code, name }) {
  const pass = await writePass(identity, address, greeting.now)
  return {
    pass,
    body: {
      name, deed: await write(identity, 'deed', { server: id, serverKey: greeting.key, owner: identity.username }),
      // The code itself stays here, in case this is not the server it was meant for.
      proof: encode(hmac(sha256, bytesOf(readKey(code)), bytesOf(pass))),
    },
  }
}
