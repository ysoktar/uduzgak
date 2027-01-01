import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { readInstaller } from '../server/passes.mjs'
import { serverVersion } from '../shared/version.mjs'

const minute = 60_000
const quiet = 10 * minute
const longest = 24 * 60 * minute

export function isNewer(version, than) {
  const [left, right] = [version, than].map(text => text.split('.').map(Number))
  const at = left.findIndex((part, index) => part !== right[index])
  return at >= 0 && left[at] > right[at]
}

/**
 * Looks for a newer version on the website every hour, and installs it when nobody uses the server, or after a day.
 * The account service signs what it offers. So nobody between it and this computer can offer something else, or something older.
 */
export function openUpdates({ app, version, file, skipped, publicKey, lastUsed, install, log, pace = minute }) {
  let found
  let since = 0
  let failed = false
  let working = false
  let turn = 0
  let triedAt = -Infinity

  async function look() {
    const response = await fetch(app + '/api/installer')
    if (!response.ok) {return}
    const offer = readInstaller(publicKey(), (await response.json()).installer)
    if (!offer || !isNewer(offer.version, version)) {
      found = undefined
    } else if (found?.sum !== offer.sum) {
      found = offer
      since = Date.now()
    }
  }

  /** Downloads it, and hands over to it. */
  async function update(show) {
    if (!found || working) {return}
    working = true
    failed = false
    triedAt = Date.now()
    try {
      // The sum in the address keeps an earlier one in some cache out of the way.
      const response = await fetch(app + '/uduzgak-server.exe?v=' + found.sum.slice(0, 16))
      if (!response.ok) {throw new Error('The download of the update failed with ' + response.status)}
      const bytes = Buffer.from(await response.arrayBuffer())
      if (createHash('sha256').update(bytes).digest('hex') !== found.sum) {throw new Error('The downloaded update is not the expected one')}
      writeFileSync(file, bytes, { mode: 0o700 })
      log('Updating to ' + found.version)
      await install(show)
    } catch (error) {
      log(error.message)
      failed = true
    } finally {working = false}
  }

  async function check() {
    if (turn++ % 60 === 0) {await look()}
    if (!found || found.version === skipped() || Date.now() - triedAt < 60 * pace) {return}
    const now = Date.now()
    // The app cannot work with this one any more, or nobody would notice.
    if (found.needs > serverVersion || now - lastUsed() > quiet || now - since > longest) {await update(false)}
  }

  const again = () => check().catch((/** @type {unknown} */ error) => log(error instanceof Error ? error.message : String(error)))
  const timer = setInterval(() => {void again()}, pace)
  void again()
  return {
    get state() {return found && { version: found.version, failed, working, skipped: found.version === skipped() }},
    now: () => update(true),
    close() {clearInterval(timer)},
  }
}

/** What the new version does with the old one. If the new one does not start, the old one comes back. */
export async function takeOver({ stop, install, launch, runs, restore, skip, log }) {
  await stop()
  try {
    await install()
    launch()
    if (await runs()) {return true}
    log('The new version does not start')
  } catch (error) {log(error.stack)}
  await stop()
  skip()
  await restore()
  launch()
  return false
}
