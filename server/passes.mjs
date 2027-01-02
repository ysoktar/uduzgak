import { createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'

const passLifetime = 10 * 60_000
const clockError = 60_000
const dsaEncoding = 'ieee-p1363'

/** A public key as people send it. Returns nothing unless it is one of ours, written in the one right way. */
export function parseKey(text) {
  if (typeof text !== 'string' || text.length > 200) {return undefined}
  try {
    const key = createPublicKey({ key: Buffer.from(text, 'base64url'), format: 'der', type: 'spki' })
    return key.asymmetricKeyDetails.namedCurve === 'prime256v1' && nameOf(key) === text ? key : undefined
  } catch {return undefined}
}

function nameOf(publicKey) {
  return publicKey.export({ type: 'spki', format: 'der' }).toString('base64url')
}

/** The pair of keys of a server. */
export function newKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  return { key: nameOf(publicKey), secret: privateKey.export({ type: 'pkcs8', format: 'pem' }) }
}

/** The same statements as in shared/keys.mjs: signed, with the key of who signed them inside. */
export function writeSigned({ key, secret }, kind, content) {
  const body = Buffer.from(JSON.stringify({ ...content, kind, key })).toString('base64url')
  return body + '.' + sign('sha256', Buffer.from(body), { key: secret, dsaEncoding }).toString('base64url')
}

/** Proves who wrote it only to someone who knows the key it returns. */
export function readSigned(kind, text) {
  const [body, signature, ...rest] = typeof text === 'string' ? text.split('.') : []
  if (!signature || rest.length) {return undefined}
  let content
  try {content = JSON.parse(Buffer.from(body, 'base64url').toString())} catch {return undefined}
  const key = parseKey(content?.key)
  return key && content.kind === kind && verify('sha256', Buffer.from(body), { key, dsaEncoding }, Buffer.from(signature, 'base64url')) ? content : undefined
}

/** Who someone says they are to the server at this address. Whether the key is theirs is for the server to know. */
export function readPass(text, address) {
  const pass = readSigned('pass', text)
  const left = pass ? pass.expires - Date.now() : Number.NaN
  return left > -clockError && left <= passLifetime + clockError && (address === undefined || pass.address === address) ? pass : undefined
}

/** What the website offers as the server for Windows. "needs" is the oldest server the app works with. */
export function signInstaller(privateKey, { version, sum, needs }) {
  const body = Buffer.from(JSON.stringify({ installer: version, sum, needs })).toString('base64url')
  return body + '.' + sign(null, Buffer.from(body), privateKey).toString('base64url')
}

export function readInstaller(publicKey, text) {
  const [body, signature] = typeof text === 'string' ? text.split('.') : []
  if (!signature || !verify(null, Buffer.from(body), publicKey, Buffer.from(signature, 'base64url'))) {return undefined}
  const { installer, sum, needs } = JSON.parse(Buffer.from(body, 'base64url').toString())
  return { version: installer, sum, needs }
}
