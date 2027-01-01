import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it } from 'vitest'
import { demoPassword } from '../shared/demo-users.mjs'
import { password, startService } from '../test/server.mjs'

let app
afterEach(() => app.stop())

it('signs in, survives a restart and signs out', async () => {
  app = await startService()
  const ada = await app.signUp(' Ada ')
  expect(ada.username).toBe('ada')
  expect(readdirSync(app.files('ada'))).toEqual(['My files.server'])
  app.restart()
  expect(await ada.status('tree')).toBe(200)
  const again = await app.enter('login', { username: 'ada', password })
  await app.send('account/logout', { cookie: again.cookie, body: {} })
  expect((await again.account('places')).status).toBe(401)
  expect(await ada.status('tree')).toBe(200)
})

it('refuses weak sign-ups and wrong passwords', async () => {
  app = await startService()
  await app.signUp('ada')
  const attempt = async (action, body) => (await app.send('account/' + action, { body })).status
  expect(await attempt('register', { username: 'ada', password })).toBe(409)
  expect(await attempt('register', { username: '../x', password })).toBe(400)
  expect(await attempt('register', { username: 'bob', password: 'short' })).toBe(400)
  expect(await attempt('login', { username: 'ada', password: password + '!' })).toBe(401)
  expect(await attempt('login', { username: 'nobody', password })).toBe(401)
  for (let index = 0; index < 20; index++) {await attempt('login', { username: 'ada', password: 1 })}
  expect(await attempt('login', { username: 'ada', password })).toBe(429)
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
  const attempt = async address => (await app.send('account/login', { body: { username: 'ada', password: 1 }, headers: { 'X-Forwarded-For': '1.1.1.1, ' + address } })).status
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
  const remote = await app.send('account/login', { body: { username: 'demo-ada', password: demoPassword }, headers: { 'X-Forwarded-For': '203.0.113.5' } })
  expect(remote.status).toBe(401)
  expect(readdirSync(app.files('demo-ada', 'Robot project'))).toContain('Budget.note')
})

it('gives new demo users to another version of the accounts', async () => {
  app = await startService({ demo: true })
  const enter = () => app.enter('login', { username: 'demo-ada', password: demoPassword })
  const ada = await enter()
  await ada.call('delete', 'demo-ada/Robot project', {})
  app.restart()
  expect(await ada.status('people', 'demo-ada/Robot project')).toBe(404)
  const db = new DatabaseSync(join(app.directory, 'accounts.sqlite'))
  db.exec('PRAGMA user_version=1')
  db.close()
  app.restart()
  expect((await (await enter()).json('tree')).children.map(node => node.name)).toContain('Robot project')
  expect((await app.send('account/register', { body: { username: 'demo-eve', password } })).status).toBe(400)
})

it('keeps an optional name and email for the person alone, and changes the password', async () => {
  app = await startService()
  const send = (path, cookie, body, as = 'ada') => app.send('account' + path, { cookie, body, headers: { 'X-Account': as } })
  expect((await app.send('account/register', { body: { username: 'zoe', password, email: 'nope' } })).status).toBe(400)
  const ada = await app.enter('register', { username: 'ada', password, name: ' Ada L ', email: 'ada@example.com' })
  expect(await (await send('', ada.cookie)).json()).toMatchObject({ username: 'ada', name: 'Ada L', email: 'ada@example.com' })
  const bob = await app.enter('register', { username: 'bob', password })
  expect(await (await bob.account('user?name=ada')).json()).toEqual({ username: 'ada' })
  expect(await (await send('/profile', ada.cookie, { name: '', email: '' })).json()).toMatchObject({ username: 'ada', name: null, email: null })
  expect((await send('/profile', ada.cookie, { name: 'x' }, 'bob')).status).toBe(401)
  expect((await send('/profile', '', { name: 'x' })).status).toBe(401)
  const phone = await app.enter('login', { username: 'ada', password })
  const next = 'another long password'
  expect((await send('/password', ada.cookie, { current: 'wrong password', password: next })).status).toBe(403)
  expect((await send('/password', ada.cookie, { current: password, password: 'short' })).status).toBe(400)
  expect((await send('/password', ada.cookie, { current: password, password: next })).status).toBe(200)
  expect((await ada.account('places')).status).toBe(200)
  expect((await phone.account('places')).status).toBe(401)
  await expect(app.enter('login', { username: 'ada', password })).rejects.toThrow('401')
  await app.enter('login', { username: 'ada', password: next })
})

it('starts empty when the accounts are from another version, and leaves files alone', async () => {
  app = await startService()
  await app.signUp('ada')
  const files = app.files('ada')
  const db = new DatabaseSync(join(app.directory, 'accounts.sqlite'))
  db.exec('PRAGMA user_version=1')
  db.close()
  app.restart()
  await expect(app.enter('login', { username: 'ada', password })).rejects.toThrow('401')
  expect(readdirSync(files)).toEqual(['My files.server'])
})

it('lets everyone use a public demo, without uploads, servers or traces', async () => {
  app = await startService({ demo: 'public', embed: false })
  const from = { 'X-Forwarded-For': '203.0.113.5' }
  expect((await app.send('account/login', { body: { username: 'demo-ada', password: demoPassword }, headers: from })).status).toBe(200)
  expect(await (await app.send('account')).json()).toMatchObject({ demo: 'public', embed: false })
  const ada = await app.enter('login', { username: 'demo-ada', password: demoPassword })
  expect((await ada.upload('demo-ada/Robot project', 'a.html', Buffer.from('x'))).status).toBe(403)
  expect((await ada.account('server-add', { address: 'https://files.example.com' })).status).toBe(403)
  const [own] = (await (await ada.account('places')).json()).servers
  expect((await ada.account('server-remove', { id: own.id })).status).toBe(403)
  expect((await app.send('account/profile', { cookie: ada.cookie, body: { name: 'x' }, headers: { 'X-Account': 'demo-ada' } })).status).toBe(400)
  expect(await ada.status('create', 'demo-ada/Graffiti.note', {})).toBe(200)
  const eve = await app.enter('register', { username: 'eve', password })
  expect((await eve.account('server-add', { address: 'https://files.example.com' })).status).toBe(200)
  app.restart()
  const again = await app.enter('login', { username: 'demo-ada', password: demoPassword })
  const names = (await again.json('tree')).children.map(node => node.name)
  expect(names).toContain('Robot project')
  expect(names).not.toContain('Graffiti.note')
  expect((await (await eve.account('places')).json()).servers).toHaveLength(1)
})
