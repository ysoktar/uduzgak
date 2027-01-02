import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it } from 'vitest'
import { demoPassword } from '../shared/demo-users.mjs'
import { createKey, fromRecovery, lockAgain, openKey } from '../shared/keys.mjs'
import { openerOf, password, startService } from '../test/server.mjs'

let app
afterEach(() => app.stop())

it('signs in, survives a restart and signs out', async () => {
  app = await startService()
  const ada = await app.signUp(' Ada ')
  expect(ada.username).toBe('ada')
  expect(readdirSync(app.files('ada'))).toEqual(['My files.server'])
  await app.restart()
  expect(await ada.status('tree')).toBe(200)
  const again = await app.enter('login', { username: 'ada', password })
  await app.send('account/logout', { cookie: again.cookie, body: {} })
  expect((await again.account('places')).status).toBe(401)
  expect(await ada.status('tree')).toBe(200)
})

it('refuses bad sign-ups and wrong passwords', async () => {
  app = await startService()
  await app.signUp('ada')
  const attempt = async (action, body) => (await app.send('account/' + action, { body })).status
  await expect(app.signUp('ada')).rejects.toThrow('409')
  await expect(app.signUp('../x')).rejects.toThrow('400')
  const { account } = await createKey(await openerOf('bob'))
  for (const wrong of [{ key: 'x' }, { key: account.key + 'A' }, { proof: password }, { locked: '' }, { recovery: undefined }]) {
    expect(await attempt('register', { ...account, ...wrong })).toBe(400)
  }
  await expect(app.enter('login', { username: 'ada', password: password + '!' })).rejects.toThrow('401')
  await expect(app.enter('login', { username: 'nobody', password })).rejects.toThrow('401')
  for (let index = 0; index < 20; index++) {await attempt('login', { username: 'ada', proof: 1 })}
  await expect(app.enter('login', { username: 'ada', password })).rejects.toThrow('429')
})

it('never learns passwords, recovery codes or secret keys', async () => {
  app = await startService()
  const ada = await app.signUp('ada')
  const row = JSON.stringify(new DatabaseSync(join(app.directory, 'accounts.sqlite')).prepare('SELECT * FROM users').get())
  const { proof, lock, username } = await openerOf('ada')
  for (const secret of [password, ada.code, proof]) {expect(row).not.toContain(secret)}
  // A lock that belongs to someone else, or that was changed, does not open.
  const { locked } = JSON.parse(row)
  await expect(openKey(locked, { lock, username: 'bob' })).rejects.toThrow()
  await expect(openKey((locked[0] === 'A' ? 'B' : 'A') + locked.slice(1), { lock, username })).rejects.toThrow()
  expect((await openKey(locked, { lock, username })).key).toBe(ada.identity.key)
})

it('rejects other sites and tabs that show another account', async () => {
  app = await startService()
  const ada = await app.signUp('ada')
  const { cookie } = ada
  const headers = { 'X-Account': 'ada' }
  expect((await app.send('places', { cookie, headers: { ...headers, Origin: 'http://evil.example' } })).status).toBe(403)
  expect((await app.send('places', { cookie, headers: { ...headers, 'X-Uduzgak': '' } })).status).toBe(403)
  expect((await app.send('places', { cookie, headers: { 'X-Account': 'bob' } })).status).toBe(401)
  expect((await app.send('places', { headers })).status).toBe(401)
})

it('counts attempts for each address behind a proxy', async () => {
  app = await startService()
  const attempt = async address => (await app.send('account/login', { body: { username: 'ada', proof: 1 }, headers: { 'X-Forwarded-For': '1.1.1.1, ' + address } })).status
  for (let index = 0; index < 20; index++) {expect(await attempt('203.0.113.5')).toBe(401)}
  expect(await attempt('203.0.113.5')).toBe(429)
  expect(await attempt('203.0.113.6')).toBe(401)
})

it('offers demo users that share a folder, on this computer only', async () => {
  app = await startService({ demo: true })
  const [ada, bob, cem] = await Promise.all(['demo-ada', 'demo-bob', 'demo-cem']
    .map(username => app.enter('login', { username, password: demoPassword })))
  expect((await ada.json('tree')).children.map(node => node.name)).toEqual(['Café opening', 'Diary.note', 'Groceries.list', 'Home', 'My files.server', 'Robot project', 'Start here.md'])
  const { id } = (await ada.json('tree')).children.find(node => node.name === 'Robot project')
  expect((await bob.connect('demo-ada', id)).node.children.map(node => node.name)).toEqual(['General.chat', 'Hardware', 'Meetings', 'People.people', 'Plan.md', 'Software', 'Tasks.list'])
  expect((await ada.json('list', 'demo-ada/Robot project/Tasks.list')).tasks[0].due).toMatch(/^\d{4}-\d\d-\d\d$/)
  const { messages } = await bob.json('chat', 'demo-ada/Robot project/General.chat')
  expect(messages).toHaveLength(14)
  expect(messages.at(-1).created).toBeLessThan(Date.now())
  const list = 'demo-ada/Robot project/Tasks.list'
  expect(await bob.status('list', list, { add: { title: 'Hi' } })).toBe(200)
  expect(await bob.status('delete', 'demo-ada/Robot project/Plan.md', {})).toBe(403)
  expect(await cem.status('list', list, { add: { title: 'Hi' } })).toBe(403)
  const remote = await app.send('account/login', { body: { username: 'demo-ada', proof: (await openerOf('demo-ada', demoPassword)).proof }, headers: { 'X-Forwarded-For': '203.0.113.5' } })
  expect(remote.status).toBe(401)
  expect(readdirSync(app.files('demo-ada', 'Robot project'))).toContain('Budget.note')
})

it('gives new demo users to another version of the accounts', async () => {
  app = await startService({ demo: true })
  const enter = () => app.enter('login', { username: 'demo-ada', password: demoPassword })
  const ada = await enter()
  await ada.call('delete', 'demo-ada/Robot project', {})
  await app.restart()
  expect(await ada.status('people', 'demo-ada/Robot project')).toBe(404)
  const db = new DatabaseSync(join(app.directory, 'accounts.sqlite'))
  db.exec('PRAGMA user_version=1')
  db.close()
  await app.restart()
  expect((await (await enter()).json('tree')).children.map(node => node.name)).toContain('Robot project')
  await expect(app.signUp('demo-eve')).rejects.toThrow('400')
})

it('keeps an optional name and email for the person alone', async () => {
  app = await startService()
  const send = (cookie, body, as = 'ada') => app.send('account' + (body ? '/profile' : ''), { cookie, body, headers: { 'X-Account': as } })
  await expect(app.enter('register', { username: 'zoe', password, email: 'nope' })).rejects.toThrow('400')
  const ada = await app.enter('register', { username: 'ada', password, name: ' Ada L ', email: 'ada@example.com' })
  expect(await (await send(ada.cookie)).json()).toMatchObject({ username: 'ada', name: 'Ada L', email: 'ada@example.com' })
  const bob = await app.enter('register', { username: 'bob', password })
  expect(await (await bob.account('people?names=ada,nobody')).json()).toEqual({ people: [{ username: 'ada', key: ada.identity.key }] })
  expect(await (await send(ada.cookie, { name: '', email: '' })).json()).toMatchObject({ username: 'ada', name: null, email: null })
  expect((await send(ada.cookie, { name: 'x' }, 'bob')).status).toBe(401)
  expect((await send('', { name: 'x' })).status).toBe(401)
})

it('changes the password without changing the key', async () => {
  app = await startService()
  const ada = await app.signUp('ada')
  const phone = await app.enter('login', { username: 'ada', password })
  const next = 'another long password'
  const [before, after, wrong] = await Promise.all([password, next, 'wrong password'].map(secret => openerOf('ada', secret)))
  const post = async (action, body) => ada.account('account/' + action, body)
  expect((await post('unlock', { current: wrong.proof })).status).toBe(403)
  const { locked } = await (await post('unlock', { current: before.proof })).json()
  const lock = await lockAgain(locked, before, after)
  expect((await post('password', { current: wrong.proof, lock })).status).toBe(403)
  expect((await post('password', { current: before.proof, lock: { proof: 'x' } })).status).toBe(400)
  expect((await post('password', { current: before.proof, lock })).status).toBe(200)
  expect((await ada.account('places')).status).toBe(200)
  expect((await phone.account('places')).status).toBe(401)
  await expect(app.enter('login', { username: 'ada', password })).rejects.toThrow('401')
  const again = await app.enter('login', { username: 'ada', password: next })
  expect(again.identity.key).toBe(ada.identity.key)
  expect(await again.status('tree')).toBe(200)
})

it('opens the same key with the recovery code, and lets nobody in with a wrong one', async () => {
  app = await startService()
  const ada = await app.signUp('ada')
  const recover = async (code, lock) => app.send('account/recover', { body: { username: 'ada', proof: (await fromRecovery('ada', code)).proof, lock } })
  expect((await recover('11111-11111-11111-11111-11111')).status).toBe(401)
  const first = await recover(ada.code.toLowerCase())
  const { locked, username } = await first.json()
  // So far it only got the locked key, and is not signed in.
  expect(username).toBeNull()
  const code = await fromRecovery('ada', ada.code)
  const next = await openerOf('ada', 'the new password')
  const response = await recover(ada.code, await lockAgain(locked, code, next))
  expect(response.status).toBe(200)
  expect((await ada.account('places')).status).toBe(401)
  const again = await app.enter('login', { username: 'ada', password: 'the new password' })
  expect(await again.status('tree')).toBe(200)
})

it('tells people about a folder that someone shared with them, until they answer', async () => {
  app = await startService()
  const ada = await app.signUp('ada')
  const bob = await app.signUp('bob', { server: false })
  const { id } = await (await ada.account('folder-add', { server: app.homes.get('ada') })).json()
  const waiting = async () => (await (await bob.account('places')).json()).invitations
  expect((await bob.account('invite', { folder: id, person: 'bob' })).status).toBe(404)
  // Whether there is such a person is not told.
  expect((await ada.account('invite', { folder: id, person: 'nobody' })).status).toBe(200)
  for (let times = 0; times < 2; times++) {await ada.account('invite', { folder: id, person: 'bob' })}
  expect(await waiting()).toEqual([{ id, server: app.homes.get('ada'), address: '/servers/' + app.homes.get('ada'), owner: 'ada' }])
  await ada.account('invite-back', { folder: id, person: 'bob' })
  expect(await waiting()).toEqual([])
  await ada.account('invite', { folder: id, person: 'bob' })
  await bob.account('invite-end', { folder: id })
  expect(await waiting()).toEqual([])
})

it('starts empty when the accounts are from another version, and leaves files alone', async () => {
  app = await startService()
  await app.signUp('ada')
  const files = app.files('ada')
  const db = new DatabaseSync(join(app.directory, 'accounts.sqlite'))
  db.exec('PRAGMA user_version=1')
  db.close()
  await app.restart()
  await expect(app.enter('login', { username: 'ada', password })).rejects.toThrow('401')
  expect(readdirSync(files)).toEqual(['My files.server'])
})

it('lets everyone use a public demo, without uploads, servers or traces', async () => {
  app = await startService({ demo: 'public', embed: false })
  const from = { 'X-Forwarded-For': '203.0.113.5' }
  expect((await app.send('account/login', { body: { username: 'demo-ada', proof: (await openerOf('demo-ada', demoPassword)).proof }, headers: from })).status).toBe(200)
  expect(await (await app.send('account')).json()).toMatchObject({ demo: 'public', embed: false })
  const ada = await app.enter('login', { username: 'demo-ada', password: demoPassword })
  expect((await ada.upload('demo-ada/Robot project', 'a.html', Buffer.from('x'))).status).toBe(403)
  expect((await ada.account('server-add', { address: 'https://files.example.com' })).status).toBe(403)
  const [own] = (await (await ada.account('places')).json()).servers
  expect((await ada.account('server-remove', { id: own.id })).status).toBe(403)
  expect((await app.send('account/profile', { cookie: ada.cookie, body: { name: 'x' }, headers: { 'X-Account': 'demo-ada' } })).status).toBe(400)
  expect(await ada.status('create', 'demo-ada/Graffiti.note', {})).toBe(200)
  const eve = await app.enter('register', { username: 'eve', password })
  expect((await eve.account('server-add', { address: 'https://files.example.com', key: eve.identity.key })).status).toBe(200)
  await app.restart()
  const again = await app.enter('login', { username: 'demo-ada', password: demoPassword })
  const names = (await again.json('tree')).children.map(node => node.name)
  expect(names).toContain('Robot project')
  expect(names).not.toContain('Graffiti.note')
  expect((await (await eve.account('places')).json()).servers).toHaveLength(1)
})
