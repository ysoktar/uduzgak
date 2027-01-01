import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startService } from '../test/server.mjs'
import { findRunning, openProgram, quitRunning } from './program.mjs'

let service, ada, base, program, tunnels
const options = () => ({
  base, app: service.url, version: '1.2.3', port: 0, prepare: () => undefined, remove: vi.fn(), ended: vi.fn(), log: () => undefined,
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
/** What the app does with the link on the page. */
async function claim() {
  const link = new URLSearchParams((await page()).replaceAll('&#38;', '&').match(/#(setup=[^"]+)/)[1])
  const { id, token } = await (await ada.account('server-add', { address: link.get('address') })).json()
  const { pass } = await (await ada.account('pass?server=' + id)).json()
  const response = await fetch('http://127.0.0.1:' + tunnels[0].port + '/api/claim', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pass }, body: JSON.stringify({ code: link.get('setup'), name: 'Home', token }),
  })
  expect(response.status).toBe(200)
  return id
}

beforeEach(async () => {
  service = await startService()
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
  expect((await service.send('address', { body: { token: 'made.up', address: 'https://evil.example.com' } })).status).toBe(401)
  const { id } = await (await ada.account('server-add', { address: 'https://one.example.com' })).json()
  const { pass } = await (await ada.account('pass?server=' + id)).json()
  expect((await service.send('address', { body: { token: pass, address: 'https://evil.example.com' } })).status).toBe(401)
  expect(await address()).toBe('https://one.example.com')
})
