import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { write, writeClaim } from '../shared/keys.mjs'
import { greet, startService } from '../test/server.mjs'
import { findRunning, openProgram, quitRunning, skipUpdate } from './program.mjs'
import { isNewer, takeOver } from './update.mjs'

let service, ada, base, program, tunnels, offer
const installed = vi.fn()
const content = Buffer.from('a newer program')
const options = () => ({
  base, app: service.url, version: '1.2.3', port: 0, prepare: () => undefined, remove: vi.fn(), ended: vi.fn(), log: () => undefined,
  update: { file: join(base, 'update.exe'), install: installed, pace: 20 },
  tunnel(tunnel) {
    tunnels.push(tunnel)
    return () => undefined
  },
})
const page = async () => (await fetch(program.url)).text()
const post = (action, form = {}) => fetch(program.url + action, { method: 'POST', body: new URLSearchParams(form), redirect: 'manual' })
const address = async () => (await (await ada.account('places')).json()).servers.at(-1)?.address

async function open() {
  tunnels = []
  program = await openProgram(options())
  await vi.waitFor(() => expect(tunnels).toHaveLength(1))
}
async function restart() {
  program.close()
  await open()
  await new Promise(resolve => {setTimeout(resolve, 200)})
}
const report = async statement => (await service.send('address', { body: { statement } })).status
/** What the app does with the link on the page. */
async function claim() {
  const link = new URLSearchParams((await page()).replaceAll('&#38;', '&').match(/#(setup=[^"]+)/)[1])
  const address = link.get('address')
  const local = 'http://127.0.0.1:' + tunnels[0].port
  const greeting = await greet(local)
  const { id } = await (await ada.account('server-add', { address, key: greeting.key })).json()
  const { pass, body } = await writeClaim(ada.identity, { address, greeting, id, code: link.get('setup'), name: 'Home' })
  const response = await fetch(local + '/api/claim', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pass }, body: JSON.stringify(body) })
  expect(response.status).toBe(200)
  return id
}

beforeEach(async () => {
  installed.mockReset()
  offer = { version: '1.2.3', sum: createHash('sha256').update(content).digest('hex'), send: (_, res) => {res.end(content)} }
  service = await startService({ installer: offer })
  ada = await service.signUp('ada', { server: false })
  base = mkdtempSync(join(tmpdir(), 'uduzgak-installer-'))
  await open()
})
afterEach(async () => {
  program.close()
  await service.stop()
  rmSync(base, { recursive: true, force: true })
})

it('shows a link to connect it, and keeps its address up to date', async () => {
  expect(await page()).toContain('Getting ready')
  tunnels[0].opened('https://one.example.com')
  await claim()
  expect(await page()).toContain('belongs to ada')
  expect(await address()).toBe('https://one.example.com')
  tunnels[0].closed()
  expect(await page()).toContain('no connection')
  tunnels[0].opened('https://two.example.com')
  await vi.waitFor(async () => expect(await address()).toBe('https://two.example.com'))
  // The same after the computer was off.
  program.close()
  await open()
  tunnels[0].opened('https://three.example.com')
  await vi.waitFor(async () => expect(await address()).toBe('https://three.example.com'))
})

it('gets a new key when its account let go of it', async () => {
  tunnels[0].opened('https://one.example.com')
  const id = await claim()
  await ada.account('server-remove', { id })
  tunnels[0].opened('https://two.example.com')
  await vi.waitFor(async () => expect(await page()).toContain('was disconnected'))
  expect((await post('again')).status).toBe(303)
  tunnels[1].opened('https://two.example.com')
  tunnels.shift()
  await claim()
  expect(await page()).toContain('belongs to ada')
})

it('takes a domain, and goes back to the free address', async () => {
  expect((await post('own', { address: 'nonsense', token: 'x'.repeat(50) })).status).toBe(400)
  expect((await post('own', { address: 'files.example.com', token: 'short' })).status).toBe(400)
  await post('own', { address: 'files.example.com', token: 'x'.repeat(50) })
  expect(tunnels[1].own).toEqual({ address: 'https://files.example.com', token: 'x'.repeat(50) })
  await post('own')
  expect(tunnels[2].own).toBeUndefined()
})

it('only answers to its secret address, and quits for a newer one', async () => {
  const { origin } = new URL(program.url)
  for (const path of ['/', '/quit', '/version']) {expect((await fetch(origin + path, { method: 'POST' })).status).toBe(404)}
  expect(await findRunning(base)).toEqual({ url: program.url, version: '1.2.3' })
  await quitRunning(base)
  expect(await findRunning(base)).toBeUndefined()
  expect(existsSync(join(base, 'settings', 'control.json'))).toBe(false)
})

it('refuses an address from anyone but the server', async () => {
  tunnels[0].opened('https://one.example.com')
  const server = await claim()
  const move = { server, address: 'https://evil.example.com', at: Date.now() + 1000 }
  for (const statement of ['made.up', undefined, await write(ada.identity, 'address', move)]) {expect(await report(statement)).toBe(401)}
  expect(await address()).toBe('https://one.example.com')
})

it('updates itself, but only to something newer that is signed and complete', async () => {
  expect(['1.2.4', '1.10.0', '2.0.0', '1.2.3', '1.2.2', '0.9.9'].map(version => isNewer(version, '1.2.3'))).toEqual([true, true, true, false, false, false])
  await restart()
  offer.version = '1.2.2'
  await restart()
  expect(installed).not.toHaveBeenCalled()
  offer.version = '1.3.0'
  const { sum } = offer
  offer.sum = '0'.repeat(64)
  await restart()
  expect(installed).not.toHaveBeenCalled()
  tunnels[0].opened('https://one.example.com')
  await claim()
  expect(await page()).toContain('could not be downloaded')
  offer.sum = sum
  await restart()
  await vi.waitFor(() => expect(installed).toHaveBeenCalledWith(false))
  expect(readFileSync(join(base, 'update.exe'))).toEqual(content)
})

it('waits while someone uses it, and for a version that did not start here', async () => {
  tunnels[0].opened('https://one.example.com')
  await claim()
  offer.version = '1.3.0'
  skipUpdate(base, '1.3.0')
  program.close()
  await open()
  tunnels[0].opened('https://one.example.com')
  await vi.waitFor(async () => expect(await page()).toContain('did not start on this computer'))
  expect(installed).not.toHaveBeenCalled()
  offer.version = '1.2.3'
  program.close()
  await open()
  tunnels[0].opened('https://one.example.com')
  await fetch('http://127.0.0.1:' + tunnels[0].port + '/api/tree')
  offer.version = '1.3.1'
  await vi.waitFor(async () => expect(await page()).toContain('when nobody uses the server'), 3000)
  expect(installed).not.toHaveBeenCalled()
  expect(await (await post('update')).text()).toContain('Updating')
  await vi.waitFor(() => expect(installed).toHaveBeenCalledWith(true))
})

it('goes back to the old version when the new one does not start', async () => {
  const steps = []
  const step = name => () => {steps.push(name)}
  const parts = { stop: step('stop'), install: step('install'), launch: step('launch'), restore: step('restore'), skip: step('skip'), log: () => undefined }
  expect(await takeOver({ ...parts, runs: () => true })).toBe(true)
  expect(steps.splice(0)).toEqual(['stop', 'install', 'launch'])
  expect(await takeOver({ ...parts, runs: () => false })).toBe(false)
  expect(steps.splice(0)).toEqual(['stop', 'install', 'launch', 'stop', 'skip', 'restore', 'launch'])
  expect(await takeOver({ ...parts, install() {throw new Error('No room')}, runs: () => true })).toBe(false)
  expect(steps).toEqual(['stop', 'stop', 'skip', 'restore', 'launch'])
})
