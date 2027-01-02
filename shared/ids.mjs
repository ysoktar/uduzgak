// Digits and letters that are hard to confuse when someone reads an ID out loud.
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function lettersOf(bytes) {
  return Array.from(bytes, byte => alphabet[byte % 32]).join('')
}

function randomLetters(count) {
  return lettersOf(crypto.getRandomValues(new Uint8Array(count)))
}

function correct(text) {
  return String(text).toUpperCase().replaceAll(/[\s-]/g, '').replaceAll('O', '0').replaceAll(/[IL]/g, '1')
}

/** A secret that someone can copy or type, like 4T9WX-0C7HM-QZ2RD-81KVA-E6N3P. Nobody can guess 125 random bits. */
export function newKey() {
  return randomLetters(25).match(/.{5}/g).join('-')
}

/** The same key, whatever way it was typed. */
export function readKey(text) {
  return correct(text).replaceAll(/(.{5})(?=.)/g, '$1-')
}

/** An ID for a server or a folder, like K7F2-M9QX. It is an address, not a secret. */
export function newId() {
  const letters = randomLetters(8)
  return letters.slice(0, 4) + '-' + letters.slice(4)
}

/** Accepts an ID the way people type it. */
export function readId(text) {
  const letters = typeof text === 'string' ? correct(text) : ''
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(letters)
    ? letters.slice(0, 4) + '-' + letters.slice(4) : undefined
}

/** A folder ID, or a link with one. "from" is the code of the owner, and "once" lets one person in. */
export function readInvite(text) {
  const [, link] = /#(join=.*)$/.exec(text.trim()) ?? []
  const parts = new URLSearchParams(link ?? '')
  return { id: readId(link ? parts.get('join') : text), from: parts.get('from') ?? undefined, once: parts.get('once') ?? undefined }
}

export function writeInvite({ id, from, once }) {
  return '#join=' + id + '&from=' + from + (once ? '&once=' + once : '')
}

export function validUsername(text) {
  return typeof text === 'string' && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(text) && !text.endsWith('.')
}
