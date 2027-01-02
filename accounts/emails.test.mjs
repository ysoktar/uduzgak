import { createServer } from 'node:http'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createKey } from '../shared/keys.mjs'
import { openerOf, password, startService } from '../test/server.mjs'
import { openMail } from './mail.mjs'

let app, sent, ada, broken
const address = 'ada@example.com'
const lastLink = () => new URLSearchParams(new URL(sent.at(-1).link.url).hash.slice(1))
const post = async (action, body) => (await app.send('account/' + action, { body })).status
const mine = async person => (await person.account('account')).json()

beforeEach(async () => {
  sent = []
  broken = false
  app = await startService({ mail: {
    app: 'https://uduzgak.test',
    async send(message) {
      if (broken) {throw new Error('No')}
      sent.push(message)
    },
  } })
  ada = await app.enter('register', { username: 'ada', password, email: address })
})
afterEach(() => app.stop())

const confirm = () => post('confirm', { secret: lastLink().get('confirm') })
async function setEmail(person, email, secret = password) {
  return (await person.account('account/email', { current: (await openerOf(person.username, secret)).proof, email })).status
}
async function resetWith(secret, username = 'ada', next = 'a brand new password') {
  const { account, identity } = await createKey(await openerOf(username, next))
  const response = await app.send('account/reset', { body: { ...account, secret } })
  return { response, identity }
}

it('uses an address only after it is confirmed', async () => {
  expect(sent.map(({ to, subject }) => [to, subject])).toEqual([[address, 'Confirm your email address']])
  expect(sent[0].link.url).toMatch(/^https:\/\/uduzgak\.test\/#confirm=[\w-]{43}&name=ada$/)
  expect(await mine(ada)).toMatchObject({ email: address, confirmed: false, mail: true })
  expect(await post('forgot', { name: 'ada' })).toBe(200)
  expect(sent).toHaveLength(1)
  expect(await post('confirm', { secret: 'x'.repeat(43) })).toBe(410)
  expect(await confirm()).toBe(200)
  expect(await confirm()).toBe(410)
  expect(await mine(ada)).toMatchObject({ email: address, confirmed: true, news: true })
})

it('gives an account another password and key with a link that works once', async () => {
  await confirm()
  expect(await post('forgot', { name: 'ADA@example.com' })).toBe(200)
  const link = lastLink()
  expect([...link.keys()]).toEqual(['reset', 'name'])
  const secret = link.get('reset')
  await app.enter('register', { username: 'bob', password })
  expect((await resetWith(secret, 'bob')).response.status).toBe(410)
  // A link for one thing is of no use for another.
  expect(await post('confirm', { secret })).toBe(410)
  expect(await post('reset', { username: 'ada', secret, key: 'x' })).toBe(400)
  const { response, identity } = await resetWith(secret)
  expect(response.status).toBe(200)
  expect(sent.at(-1)).toMatchObject({ to: address, subject: 'Your password was changed' })
  expect((await resetWith(secret)).response.status).toBe(410)
  // The old password, sessions and key are of no use any more.
  expect((await ada.account('places')).status).toBe(401)
  await expect(app.enter('login', { username: 'ada', password })).rejects.toThrow('401')
  const again = await app.enter('login', { username: 'ada', password: 'a brand new password' })
  expect(again.identity.key).toBe(identity.key)
  expect(identity.key).not.toBe(ada.identity.key)
})

it('does not let whoever runs the website into a server with a new key', async () => {
  await app.addServer(ada)
  expect(await ada.status('tree')).toBe(200)
  await confirm()
  await post('forgot', { name: 'ada' })
  const { response, identity } = await resetWith(lastLink().get('reset'))
  expect(await (await app.personOf(response, identity)).status('tree')).toBe(403)
})

it('tells nobody whether there is an account, and floods no mailbox', async () => {
  await confirm()
  const answers = await Promise.all(['ada', 'nobody', 'x@example.com', undefined].map(async name => (await app.send('account/forgot', { body: { name } })).text()))
  expect(new Set(answers).size).toBe(1)
  for (let index = 0; index < 6; index++) {expect(await post('forgot', { name: 'ada' })).toBe(200)}
  expect(sent.filter(({ subject }) => subject === 'Choose a new password')).toHaveLength(3)
})

it('changes the address only with the password, and tells the old one', async () => {
  await confirm()
  await post('forgot', { name: 'ada' })
  const old = lastLink().get('reset')
  expect(await setEmail(ada, 'new@example.com', 'wrong password')).toBe(403)
  expect(await setEmail(ada, 'nope')).toBe(400)
  expect(await setEmail(ada, 'a@example.com,b@example.com')).toBe(400)
  const first = sent.length
  expect(await setEmail(ada, 'other@example.com')).toBe(200)
  const outdated = lastLink().get('confirm')
  expect(await setEmail(ada, 'new@example.com')).toBe(200)
  expect(await mine(ada)).toMatchObject({ email: 'new@example.com', confirmed: false })
  expect(await post('confirm', { secret: outdated })).toBe(410)
  expect(await confirm()).toBe(200)
  expect(sent.slice(first).map(({ to }) => to)).toEqual(['other@example.com', 'new@example.com', address])
  expect((await resetWith(old)).response.status).toBe(410)
  expect(await setEmail(ada, '')).toBe(200)
  expect(sent.at(-1).to).toBe('new@example.com')
  const before = sent.length
  await post('forgot', { name: 'ada' })
  expect(sent).toHaveLength(before)
})

it('says when an email could not be sent, and sends it again', async () => {
  broken = true
  expect(await setEmail(ada, 'new@example.com')).toBe(502)
  broken = false
  expect((await ada.account('account/email-link', {})).status).toBe(200)
  expect(sent.at(-1).to).toBe('new@example.com')
  for (let index = 0; index < 4; index++) {await ada.account('account/email-link', {})}
  expect((await ada.account('account/email-link', {})).status).toBe(429)
})

it('tells people once about a shared folder, unless they do not want that', async () => {
  await confirm()
  const bob = await app.signUp('bob')
  const offer = async () => (await (await bob.account('folder-add', { server: app.homes.get('bob') })).json()).id
  const invite = async folder => bob.account('invite', { folder, person: 'ada' })
  const folder = await offer()
  sent = []
  for (let times = 0; times < 2; times++) {await invite(folder)}
  expect(sent.map(({ to, subject }) => [to, subject])).toEqual([[address, 'bob shared a folder with you']])
  await ada.account('account/news', { on: false })
  expect(await mine(ada)).toMatchObject({ news: false })
  await invite(await offer())
  expect(sent).toHaveLength(1)
})

it('hands emails to Resend, and links only to the address in the settings', async () => {
  const got = []
  let status = 200
  const resend = createServer((req, res) => {
    let text = ''
    req.on('data', chunk => {text += chunk})
    req.on('end', () => {
      got.push({ path: req.url, headers: req.headers, body: JSON.parse(text) })
      res.writeHead(status).end('{}')
    })
  })
  await new Promise(resolve => {resend.listen(0, '127.0.0.1', resolve)})
  const settings = { RESEND_API_KEY: 'test', RESEND_URL: 'http://127.0.0.1:' + resend.address().port, EMAIL_FROM: 'uduzgak <hello@uduzgak.test>', UDUZGAK_APP: 'https://uduzgak.test/' }
  const mail = openMail(settings)
  const message = { to: address, subject: 'Hi', lines: ['One.', 'Two.'], link: { text: 'Go', url: mail.app + '/#a=1&b=2' } }
  await mail.send(message)
  expect(got[0]).toMatchObject({ path: '/emails', headers: { authorization: 'Bearer test', 'user-agent': 'uduzgak' }, body: { from: 'uduzgak <hello@uduzgak.test>', to: [address], subject: 'Hi', text: 'One.\n\nGo:\nhttps://uduzgak.test/#a=1&b=2\n\nTwo.' } })
  expect(got[0].body.html).toContain('href="https://uduzgak.test/#a=1&amp;b=2"')
  status = 429
  await expect(mail.send(message)).rejects.toThrow('429')
  await new Promise(resolve => {resend.close(resolve)})
  expect(openMail({})).toBeUndefined()
  expect(() => openMail({ RESEND_API_KEY: 'test' })).toThrow('EMAIL_FROM')
})
