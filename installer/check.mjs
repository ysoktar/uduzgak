/**
 * Installs dist/uduzgak-server.exe on this Windows computer, uses it like a person would, lets it update to dist/newer.exe, and removes it again.
 * Only for a computer that does not have the server yet. Needs the internet, because it opens a real tunnel.
 */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import manifest from '../package.json' with { type: 'json' }
import { openInstaller } from '../accounts/installer.mjs'
import { writeClaim } from '../shared/keys.mjs'
import { greet, startService } from '../test/server.mjs'
import { findRunning } from './program.mjs'
import { folder, program } from './windows.mjs'

const { version } = manifest
assert.ok(!existsSync(folder), 'There is a server on this computer already')
const base = mkdtempSync(join(tmpdir(), 'uduzgak-check-'))
/** What the website offers: the version that is here already, and later a newer one. */
const dist = name => join(import.meta.dirname, '..', 'dist', name)
const offer = openInstaller(dist('uduzgak-server.exe'), version)
const service = await startService({ installer: offer })
const env = { ...process.env, UDUZGAK_BASE: base, UDUZGAK_APP: service.url, UDUZGAK_QUIET: '1' }
const say = text => process.stdout.write(text + '\n')

async function until(what, check, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    const found = await check()
    if (found) {
      say('ok  ' + what)
      return found
    }
    await new Promise(resolve => {setTimeout(resolve, 500)})
  }
  throw new Error('Never happened: ' + what)
}
const run = (file, ...args) => spawn(file, args, { env, detached: true, stdio: 'ignore' }).unref()
const startup = () => {
  try {return execFileSync('reg', ['query', String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, '/v', 'uduzgak server']).toString()}
  catch {return ''}
}

try {
  const ada = await service.signUp('ada', { server: false })
  run(dist('uduzgak-server.exe'))
  const first = await until('it installs itself and runs', () => findRunning(base))
  const page = async () => (await fetch((await findRunning(base)).url)).text()
  assert.ok(existsSync(program))
  assert.match(startup(), /uduzgak-server\.exe" --start/)
  const link = new URLSearchParams(await until('the page has the link with the key', async () => (await page()).replaceAll('&#38;', '&').match(/#(setup=[^"]+)/)?.[1], 120))
  const address = link.get('address')
  assert.match(address, /^https:\/\/[a-z\d-]+\.trycloudflare\.com$/)
  // Cloudflare knows a new address in some places a little earlier than in others.
  const answers = async () => {
    try {return (await fetch(address + '/api/hello')).ok} catch {return false}
  }
  await until('the address leads to the server', answers)

  const greeting = await greet(address)
  const { id } = await (await ada.account('server-add', { address, key: greeting.key })).json()
  const { pass, body } = await writeClaim(ada.identity, { address, greeting, id, code: link.get('setup'), name: 'Home' })
  const claimed = await fetch(address + '/api/claim', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pass }, body: JSON.stringify(body) })
  assert.equal(claimed.status, 200)
  await until('it belongs to the account', async () => (await page()).includes('belongs to ada'))

  await fetch(first.url + 'quit', { method: 'POST' })
  await until('it stops', async () => !await findRunning(base))
  Object.assign(offer, openInstaller(dist('newer.exe'), '99.0.0'))
  run(program, '--start')
  await until('it updates itself', async () => (await findRunning(base))?.version === '99.0.0', 120)
  await until('it still belongs to the account', async () => (await page()).includes('ada'))
  await until('it tells the account its new address', async () => {
    const [server] = (await (await ada.account('places')).json()).servers
    return server.address !== address
  }, 120)

  run(program, '--remove')
  await until('it removes itself', () => !existsSync(folder) && !startup(), 30)
  assert.ok(existsSync(join(base, 'files')), 'The files stay')
} catch (error) {
  say(existsSync(join(base, 'log.txt')) ? readFileSync(join(base, 'log.txt'), 'utf8') : 'It wrote no log')
  if (existsSync(join(base, 'update.txt'))) {say(readFileSync(join(base, 'update.txt'), 'utf8'))}
  throw error
} finally {await service.stop()}
