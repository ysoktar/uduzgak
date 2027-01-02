import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join as inside } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createKey, readGreeting, write, writeClaim, writePass } from '../shared/keys.mjs'
import { greet, openerOf, startService } from '../test/server.mjs'
import { openHost } from './host.mjs'

/** Nobody has to trust the website or another server. Each test is someone who tries to be someone else. */
let app, ada, bob, robot
beforeEach(async () => {
  app = await startService()
  ada = await app.signUp('ada')
  bob = await app.signUp('bob', { server: false })
  await ada.call('create', 'ada/Robot', { folder: true })
  await ada.call('create', 'ada/Robot/Plan.md', { content: 'Go' })
  robot = await ada.offer('Robot')
})
afterEach(async () => {
  vi.useRealTimers()
  await app.stop()
})

/** Someone with a key of their own who writes any name on their pass, like a dishonest website could. */
async function pretend(username) {
  const { identity } = await createKey(await openerOf(username))
  const id = app.homes.get('ada')
  const ask = async (operation, body, pass) => app.request(app.url + '/servers/' + id + '/api/' + operation + (operation.includes('?') ? '&' : '?') + 'path=ada%2FRobot%2FPlan.md',
    { body, headers: { Authorization: 'Bearer ' + (pass ?? await writePass(identity, '/servers/' + id, Date.now())) } })
  return {
    identity, ask,
    state: async () => (await (await ask('connect?folders=' + robot)).json()).folders[0].state,
    join: async form => (await ask('join', { folder: robot, ...form })).status,
  }
}
const share = (person, access, more) => ada.json('people', 'ada/Robot', { person, access, ...more })
const member = async name => (await ada.json('people', 'ada/Robot')).members.find(({ username }) => username === name)
const link = async (gives = 'edit') => (await ada.json('link', 'ada/Robot', { gives })).once
const join = (person, form) => person.status('join', 'ada', { folder: robot, ...form })

it('accepts a pass only at its own address, while it is valid, and as it was signed', async () => {
  await share('bob', 'view')
  const { identity } = bob
  const address = '/servers/' + app.homes.get('ada')
  const call = async pass => (await app.request(app.url + address + '/api/text?path=ada/Robot/Plan.md', { headers: { Authorization: 'Bearer ' + pass } })).status
  const good = await writePass(identity, address, Date.now())
  expect(await call(good)).toBe(200)
  expect(await call(await writePass(identity, 'https://evil.example', Date.now()))).toBe(401)
  expect(await call(await writePass(identity, address, Date.now() - 12 * 60_000))).toBe(401)
  // Nobody can make one that lasts for long.
  expect(await call(await writePass(identity, address, Date.now() + 60 * 60_000))).toBe(401)
  expect(await call(await write(identity, 'deed', { user: 'bob', address, expires: Date.now() + 60_000 }))).toBe(401)
  const [body, signature] = good.split('.')
  const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), user: 'ada' })).toString('base64url')
  for (const wrong of [changed + '.' + signature, body, body + '.', good + '.x', 'x.y', '']) {expect(await call(wrong)).toBe(401)}
})

it('lets nobody in with a name alone, not even the name of the owner', async () => {
  await share('bob', 'edit')
  for (const name of ['ada', 'bob']) {
    const eve = await pretend(name)
    for (const [operation, body] of [['text'], ['tree'], ['text', { content: 'x', revision: '' }], ['people', { person: 'eve', access: 'edit' }]]) {
      expect([name, operation, (await eve.ask(operation, body)).status]).toEqual([name, operation, 403])
    }
    expect(await eve.state()).toBe('key')
  }
  // The real one still gets in.
  expect(await bob.status('text', 'ada/Robot/Plan.md')).toBe(200)
})

it('does not let someone take a name that the list has without a key', async () => {
  await ada.call('password', 'ada/Robot', { password: 'open sesame', gives: 'view' })
  await ada.call('create', 'ada/Other', { folder: true })
  await ada.offer('Other')
  expect((await ada.call('people', 'ada/Other', { person: 'cem', access: 'edit', key: 'nonsense' })).status).toBe(400)
  writeFileSync(app.files('ada', 'Other', 'People.people'), '{"people":{"cem":"edit"}}')
  await new Promise(resolve => {setTimeout(resolve, 1100)})
  const eve = await pretend('cem')
  expect(await eve.join({ password: 'open sesame' })).toBe(403)
  expect(await eve.join({ once: await link() })).toBe(403)
})

it('remembers whose key a name has, and changes it only when the owner is sure', async () => {
  expect(await share('bob', 'edit')).toMatchObject({ members: [{ username: 'bob', key: bob.identity.key, via: 'name' }] })
  const next = await pretend('bob')
  // What a dishonest website would try: name another key for someone who is in already.
  expect(await ada.status('people', 'ada/Robot', { person: 'bob', access: 'view', key: next.identity.key })).toBe(409)
  expect((await member('bob')).access).toBe('edit')
  await share('bob', undefined, { key: next.identity.key, sure: true })
  expect(await member('bob')).toMatchObject({ key: next.identity.key, via: 'code', access: 'edit' })
  expect(await next.state()).toBe('open')
  expect(await bob.status('text', 'ada/Robot/Plan.md')).toBe(403)
  // Only the owner sees keys, and how they were learned.
  expect((await (await next.ask('people')).json()).members?.[0]).toBeUndefined()
})

it('lets one person in with a personal link, once', async () => {
  const once = await link('view')
  const { invite } = await ada.json('people', 'ada/Robot')
  expect(invite.links).toMatchObject([{ gives: 'view' }])
  expect(JSON.stringify(invite) + readFileSync(app.files('ada', 'My files.server'), 'utf8')).not.toContain(once)
  expect(await join(bob, { once: '11111-11111-11111-11111-11111' })).toBe(403)
  expect(await join(bob, { once })).toBe(200)
  expect(await member('bob')).toMatchObject({ access: 'view', via: 'link' })
  const eve = await pretend('eve')
  expect(await eve.join({ once })).toBe(403)
  expect(await eve.state()).toBe('closed')
  // For someone who is in, an old link changes nothing, and a new one can give more.
  expect(await join(bob, { once })).toBe(200)
  expect(await join(bob, { once: await link() })).toBe(200)
  expect((await member('bob')).access).toBe('edit')
  // A link for eve does not make her bob.
  expect(await (await pretend('bob')).join({ once: await link() })).toBe(403)
})

it('ends links after a week, when they are taken back and when the folder closes', async () => {
  const [old, back, closed] = [await link(), await link(), await link()]
  const [, { id }] = (await ada.json('people', 'ada/Robot')).invite.links
  expect((await ada.json('link', 'ada/Robot', { cancel: id })).people.invite.links).toHaveLength(2)
  expect(await join(bob, { once: back })).toBe(403)
  await ada.call('share', 'ada/Robot', { off: true })
  await ada.offer('Robot')
  expect(await join(bob, { once: closed })).toBe(403)
  const late = await link()
  vi.useFakeTimers({ now: Date.now() + 8 * 24 * 60 * 60_000, toFake: ['Date'] })
  for (const once of [old, late]) {expect(await join(bob, { once })).toBe(403)}
  expect(await bob.status('link', 'ada/Robot', { gives: 'edit' })).toBe(404)
})

it('takes keys and links along to another server', async () => {
  const once = await link()
  await share('bob', 'view')
  const settings = await ada.json('handover', 'ada/Robot', {})
  expect(settings.keys).toEqual({ bob: { key: bob.identity.key, via: 'name' } })
  expect(settings.links).toHaveLength(1)
  await ada.call('delete', 'ada/Robot', {})
  await ada.call('create', 'ada/Copy', { folder: true })
  await ada.call('share', 'ada/Copy', settings)
  const cem = await app.signUp('cem', { server: false })
  expect(await join(cem, { once })).toBe(200)
})

/** A server of its own, at a real address. */
async function startHost(run) {
  const directory = mkdtempSync(inside(tmpdir(), 'uduzgak-host-'))
  const { key: updateKey } = await (await fetch(app.url + '/api/key')).json()
  const options = { directory: inside(directory, 'files'), settings: inside(directory, 'settings', 'server.json'), app: 'https://app.example', updateKey }
  const at = { host: openHost(options), options }
  const server = createServer((req, res) => {void at.host.handle(req, res, req.url)})
  await new Promise(resolve => {server.listen(0, '127.0.0.1', resolve)})
  const address = 'http://127.0.0.1:' + server.address().port
  try {await run(at, address)}
  finally {
    at.host.close()
    await new Promise(resolve => {
      server.close(resolve)
      server.closeAllConnections()
    })
    rmSync(directory, { recursive: true, force: true })
  }
}

async function claim(person, address, code, { id = '1111-1111', name = 'Lab', at = address } = {}) {
  const { pass, body } = await writeClaim(person.identity, { address: at, greeting: await greet(address), id, code, name })
  return (await app.request(address + '/api/claim', { body, headers: { Authorization: 'Bearer ' + pass } })).status
}
const call = async (person, address, path, headers = {}) => app.request(address + '/api/' + path, { headers: { Authorization: 'Bearer ' + await writePass(person.identity, address, Date.now()), ...headers } })

it('connects a server of its own with the code it printed, and answers only the app', () => startHost(async (at, address) => {
  expect((await call(ada, address, 'tree')).status).toBe(401)
  expect(await claim(ada, address, 'wrong')).toBe(403)
  expect(await claim(ada, address, at.host.code.toLowerCase().replaceAll('-', ' '))).toBe(200)
  expect(await claim(bob, address, at.host.code)).toBe(409)
  at.host.close()
  at.host = openHost(at.options)
  const answer = await call(ada, address, 'tree', { Origin: 'https://app.example' })
  expect((await answer.json()).children.map(node => node.name)).toEqual(['Lab.server'])
  expect(answer.headers.get('access-control-allow-origin')).toBe('https://app.example')
  const other = await fetch(address + '/api/tree', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } })
  expect(other.headers.get('access-control-allow-origin')).toBeNull()
}))

it('takes the new key of its owner with the code, and keeps everything', () => startHost(async (at, address) => {
  await claim(ada, address, at.host.code)
  const before = at.host.code
  at.host.close()
  at.host = openHost(at.options)
  const again = { identity: (await createKey(await openerOf('ada'))).identity }
  expect((await call(again, address, 'tree')).status).toBe(403)
  expect(await claim(again, address, before)).toBe(403)
  // Someone who passes the code on cannot bring their own address along.
  expect(await claim(again, address, at.host.code, { at: 'https://evil.example' })).toBe(409)
  expect(await claim(again, address, at.host.code)).toBe(200)
  expect((await (await call(again, address, 'tree')).json()).children.map(node => node.name)).toEqual(['Lab.server'])
  expect((await call(ada, address, 'tree')).status).toBe(403)
}))

it('proves which server it is, whose, and where, so nobody can stand in between', () => startHost(async (at, address) => {
  expect((await greet(address)).owner).toBeUndefined()
  await claim(ada, address, at.host.code)
  expect(await greet(address)).toMatchObject({ id: '1111-1111', owner: 'ada', ownerKey: ada.identity.key })
  const ask = async nonce => (await fetch(address + '/api/hello?nonce=' + nonce)).json()
  // A wrong server that passes on the greeting of the right one.
  expect(await readGreeting(await ask('a'), { nonce: 'a', address: 'https://evil.example' })).toBeUndefined()
  // An old greeting, and the deed of someone else next to an own greeting.
  expect(await readGreeting(await ask('a'), { nonce: 'b', address })).toBeUndefined()
  await startHost(async (_, other) => {
    const { greeting } = await (await fetch(other + '/api/hello?nonce=a')).json()
    expect(await readGreeting({ greeting, deed: (await ask('a')).deed }, { nonce: 'a', address: other })).toBeUndefined()
  })
}))

it('moves to another address only when its owner says so, and never back', () => startHost(async (at, address) => {
  await claim(ada, address, at.host.code)
  const move = async (person, to, time, server = '1111-1111') => (await app.request(address + '/api/address', { body: { statement: await write(person.identity, 'address', { server, address: to, at: time }) } })).status
  expect(await move(bob, 'https://evil.example', 1)).toBe(403)
  expect(await move(ada, 'https://new.example', 2, '2222-2222')).toBe(403)
  expect(await move(ada, 'https://new.example', 2)).toBe(200)
  expect((await call(ada, address, 'tree')).status).toBe(401)
  expect(await move(ada, 'https://old.example', 1)).toBe(403)
  expect(await move(ada, address, 3)).toBe(200)
  expect((await call(ada, address, 'tree')).status).toBe(200)
}))
