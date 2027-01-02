import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { reject } from './http.mjs'

const derive = promisify(scrypt)
let deriving = 0

/** Slow on purpose, so a stolen hash is expensive to guess. */
export async function hashPassword(password, salt) {
  if (deriving >= 3) {reject(429, 'The server is busy. Try again.')}
  deriving++
  try {return await derive(password, salt, 64, { N: 65_536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 })}
  finally {deriving--}
}

/** A salt and hash in one line of text, for a file. */
export async function sealPassword(password) {
  const salt = randomBytes(16)
  return salt.toString('base64url') + '.' + (await hashPassword(password, salt)).toString('base64url')
}

export async function matchesPassword(password, sealed) {
  const [salt, hash] = sealed.split('.').map(part => Buffer.from(part, 'base64url'))
  const supplied = await hashPassword(password, salt)
  return hash?.length === supplied.length && timingSafeEqual(hash, supplied)
}

/** Counts for each key, such as an address, and says whether that is still within what is allowed in some time. */
export function createCounter(allowed, time) {
  const attempts = new Map()
  return key => {
    const now = Date.now()
    for (const [name, value] of attempts) {
      if (value.until <= now) {attempts.delete(name)}
    }
    const slot = attempts.get(key) ?? { count: 0, until: now + time }
    if (++slot.count > allowed || attempts.size >= 4096) {return false}
    attempts.set(key, slot)
    return true
  }
}

/** Allows a number of attempts a minute for each key. */
export function createLimiter(allowed) {
  const fits = createCounter(allowed, 60_000)
  return key => {
    if (!fits(key)) {reject(429, 'Too many attempts. Wait a minute and try again.')}
  }
}
