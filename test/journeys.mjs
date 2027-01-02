/**
 * Drives the built app in Chromium the way people use it, each journey on its own server and data.
 *
 *   npm run journeys                 every journey
 *   npm run journeys -- share chat   some of them
 *
 *   npm run journeys -- --dev       with the development build, where React mounts everything twice
 *
 * Needs Chrome. CHROME_PATH selects another browser.
 * Screenshots go to SCREENSHOTS, when that is set.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { build } from 'vite'

const development = process.argv.includes('--dev')
const { CHROME_PATH, SCREENSHOTS } = process.env
const app = mkdtempSync(join(tmpdir(), 'uduzgak-app-'))
const project = '#/Robot%20project/'

function start(script, args, env) {
  const child = spawn(process.execPath, [script, ...args], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] })
  let output = ''
  child.stdout.on('data', data => {output += data})
  return {
    /** Waits for the program to print something. */
    async prints(pattern) {
      for (let tries = 0; tries < 200; tries++) {
        const match = pattern.exec(output)
        if (match) {return match[0]}
        await new Promise(resolve => {setTimeout(resolve, 50)})
      }
      throw new Error('Never printed ' + pattern + ', only: ' + output)
    },
    async stop() {
      if (child.exitCode !== null) {return}
      const stopped = new Promise(resolve => {child.once('exit', resolve)})
      child.kill()
      await stopped
    },
  }
}

async function startServer(port) {
  const directory = mkdtempSync(join(tmpdir(), 'uduzgak-journey-'))
  const url = 'http://localhost:' + port + '/'
  const mails = []
  // In the place of the service that delivers emails.
  const mailbox = createServer((req, res) => {
    let text = ''
    req.on('data', chunk => {text += chunk})
    req.on('end', () => {
      mails.push(JSON.parse(text))
      res.end('{}')
    })
  })
  await new Promise(resolve => {mailbox.listen(0, '127.0.0.1', resolve)})
  const service = start('accounts/run.mjs', [app], {
    UDUZGAK_DIR: directory, PORT: port, UDUZGAK_APP: url,
    RESEND_API_KEY: 'test', EMAIL_FROM: 'uduzgak <hello@example.com>', RESEND_URL: 'http://127.0.0.1:' + mailbox.address().port,
  })
  await service.prints(/runs on/)
  const servers = join(directory, 'servers')
  const settingsOf = id => JSON.parse(readFileSync(join(servers, id, 'settings', 'server.json'), 'utf8'))
  const id = username => readdirSync(servers).find(name => settingsOf(name).owner === username && existsSync(join(servers, name, 'files', 'My files.server')))
  const files = (username, ...path) => join(servers, id(username), 'files', ...path)
  const [{ id: robot }] = JSON.parse(readFileSync(files('demo-ada', 'My files.server'), 'utf8')).folders
  const extra = []
  return {
    url, directory, files, id, robot,
    /** The link in the newest email with some subject, once it is there. */
    async link(subject) {
      for (let tries = 0; tries < 100; tries++) {
        const mail = mails.findLast(one => one.subject === subject)
        if (mail) {return /http\S+/.exec(mail.text)[0]}
        await new Promise(resolve => {setTimeout(resolve, 50)})
      }
      throw new Error('No email “' + subject + '”, only: ' + mails.map(one => one.subject).join())
    },
    /** Ada's folder, the way the others see it. */
    shared: '#/@' + id('demo-ada') + '/Robot%20project/',
    /** A server of its own, like the ones people run at home. */
    async add(name, address) {
      const host = start('server/run.mjs', [], {
        UDUZGAK_APP: url, PORT: address, UDUZGAK_FILES: join(directory, name, 'files'), UDUZGAK_SETTINGS: join(directory, name, 'settings'),
      })
      extra.push(host)
      await host.prints(/runs on/)
      return host
    },
    async stop() {
      await Promise.all([service, ...extra].map(program => program.stop()))
      mailbox.closeAllConnections()
      mailbox.close()
      rmSync(directory, { recursive: true, force: true })
    },
  }
}

function button(scope, name) {
  return scope.getByRole('button', { name, exact: true })
}

function row(page, name) {
  return page.getByRole('main').getByRole('row', { name })
}

async function choose(page, item, action) {
  await button(page.getByRole('main'), 'Actions for ' + item).last().click()
  await button(page, action).click()
}

async function create(page, type, name) {
  await button(page.getByRole('main'), 'New').click()
  await page.getByRole('main').getByRole('group', { name: 'New item' }).getByRole('button', { name: new RegExp('^' + type) }).click()
  if (!name) {return}
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await page.getByLabel(/^Name of the new/).waitFor({ state: 'detached' })
}

const secret = 'a long enough password'

/** What a new server prints for its owner. */
function keyOf(program) {return program.prints(/([\dA-Z]{5}-){4}[\dA-Z]{5}/)}

/** Creates an account, and returns its recovery code. */
async function signUp(page, username) {
  await button(page, 'Create an account').click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel(/^Password/).fill(secret)
  await button(page, 'Create account').click()
  const code = await page.getByLabel('Recovery code').textContent()
  assert.ok(await button(page, 'Go on').isDisabled())
  await page.getByLabel('I have kept it').check()
  await button(page, 'Go on').click()
  await button(page, 'Not now').click()
  return code
}

/** Clicks right after some words in a text, and types there as fast as a person does. */
async function typeAt(field, place, text) {
  await field.evaluate((element, after) => {
    const at = element.value.indexOf(after) + after.length
    element.focus()
    element.setSelectionRange(at, at)
  }, place)
  await field.pressSequentially(text, { delay: 45 })
}

/** The text in front of the cursor that someone sees of the other person. */
function placeOf(page) {
  return page.evaluate(() => {
    const range = document.createRange()
    range.setStart(document.querySelector('.cursors'), 0)
    range.setEndBefore(document.querySelector('.cursor'))
    return range.toString()
  })
}

const journeys = {
  /** Folders and files: create, rename, move, delete, undo, find. */
  async files({ user, server }) {
    // Tall enough to drag across the whole sidebar without scrolling.
    const page = await user('demo-bob', undefined, { viewport: { width: 1200, height: 1500 } })
    const main = page.getByRole('main')
    await create(page, 'Folder', 'Trips')
    await main.getByText('This folder is empty').waitFor()
    await create(page, 'Note', 'Pack: list')
    await page.getByRole('textbox', { name: 'Pack- list.note' }).fill('Socks')
    await page.getByText('Saved', { exact: true }).waitFor()
    assert.equal(readFileSync(server.files('demo-bob', 'Trips', 'Pack- list.note'), 'utf8'), 'Socks')

    // Clicking the last part of the path renames it.
    await main.getByRole('heading', { level: 1 }).getByRole('button', { name: 'Pack- list.note' }).click()
    await page.keyboard.type('Packing')
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { level: 1, name: /Packing/ }).waitFor()
    await choose(page, 'Packing.note', 'Move…')
    await page.getByLabel('/', { exact: true }).check()
    await button(page, 'Move').click()
    await page.waitForURL('**/#/Packing.note')
    assert.deepEqual(readdirSync(server.files('demo-bob')).sort(), ['Band', 'Ideas.note', 'My files.server', 'Packing.note', 'Reading.list', 'Summer trip', 'Trips'])

    await choose(page, 'Packing.note', 'Delete')
    await page.waitForURL('**/#/')
    await button(page, 'Undo').click()
    await main.getByRole('link', { name: 'Packing.note' }).waitFor()
    assert.ok(existsSync(server.files('demo-bob', 'Packing.note')))

    await main.getByRole('row', { name: /Packing/ }).dragTo(main.getByRole('row', { name: /Trips/ }))
    await page.getByText('Moved “Packing.note” to “Trips”.').waitFor()
    await page.keyboard.press('Control+K')
    await page.keyboard.type('pack')
    await page.getByRole('navigation', { name: 'Files' }).getByRole('link', { name: /Packing/ }).click()
    await page.waitForURL('**/#/Trips/Packing.note')

    await page.goto(server.url + '#/Trips')
    await page.locator('input[type=file]').setInputFiles({ name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') })
    await main.getByRole('link', { name: 'data.csv' }).click()
    await main.getByText('a,b').waitFor()

    // The gray name is kept when you click elsewhere, the next one gets a number, and Escape creates nothing.
    await page.goto(server.url + '#/Trips')
    const files = page.getByRole('navigation', { name: 'Files' })
    const add = async type => {
      await files.getByRole('link', { name: 'Trips' }).hover()
      await button(files, 'New item in Trips').click()
      await files.getByRole('button', { name: new RegExp('^' + type) }).locator('visible=true').click()
    }
    for (const name of ['New note', 'New note 2']) {
      await add('Note')
      const field = files.getByLabel('Name of the new note')
      assert.equal(await field.getAttribute('placeholder'), name)
      assert.ok(await field.evaluate(element => element === document.activeElement))
      await main.getByRole('columnheader', { name: 'Name' }).click()
      await main.getByRole('link', { name: name + '.note', exact: true }).waitFor()
    }
    await add('Chat')
    await page.keyboard.type('Never')
    await page.keyboard.press('Escape')
    await choose(page, 'New note 2.note', 'Rename')
    await page.keyboard.type('Second')
    await main.getByRole('columnheader', { name: 'Name' }).click()
    await main.getByRole('link', { name: 'Second.note' }).waitFor()
    assert.deepEqual(readdirSync(server.files('demo-bob', 'Trips')).sort(), ['New note.note', 'Packing.note', 'Second.note', 'data.csv'])
    // The same menu is in the sidebar, for any item without opening it.
    await files.getByRole('link', { name: 'Second.note' }).hover()
    await button(files, 'Actions for Second.note').click()
    await button(files, 'Rename').locator('visible=true').click()
    await page.keyboard.type('Third')
    await page.keyboard.press('Enter')

    // Dragged out to the root folder and back, all in the sidebar.
    await files.getByRole('link', { name: 'Third.note' }).dragTo(files.getByRole('link', { name: 'Root folder' }))
    await page.getByText('Moved “Third.note” to /.').waitFor()
    assert.ok(existsSync(server.files('demo-bob', 'Third.note')))
    await files.getByRole('link', { name: 'Third.note' }).dragTo(files.getByRole('link', { name: 'Trips' }))
    await page.getByText('Moved “Third.note” to “Trips”.').waitFor()
    assert.ok(existsSync(server.files('demo-bob', 'Trips', 'Third.note')))

    // A double click renames: in place in the sidebar, and at the top after opening it from a folder.
    await files.getByRole('link', { name: 'Third.note' }).dblclick()
    await files.getByLabel('New name for Third.note').waitFor()
    await page.keyboard.type('Fourth')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/#/Trips/Fourth.note')
    await page.goto(server.url + '#/Trips')
    await main.getByRole('link', { name: 'Fourth.note' }).dblclick()
    await main.getByRole('heading', { level: 1 }).getByLabel('New name for Fourth.note').waitFor()
    await page.keyboard.type('Third')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/#/Trips/Third.note')

    assert.ok(await files.evaluate(element => element.scrollWidth <= element.clientWidth), 'The sidebar scrolls sideways')

    // A right click opens the menu at the pointer, in a folder and in the sidebar.
    await page.goto(server.url + '#/Trips')
    await main.getByRole('link', { name: 'Third.note' }).click({ button: 'right' })
    await button(main, 'Rename').locator('visible=true').waitFor()
    await page.keyboard.press('Escape')
    await files.getByRole('link', { name: 'Third.note' }).click({ button: 'right' })
    await button(files, 'Delete').locator('visible=true').click()
    await files.getByRole('link', { name: 'Third.note' }).waitFor({ state: 'detached' })
    await page.goto(server.url + '#/Gone.md')
    await main.getByText('This was moved or deleted').waitFor()
  },

  /** The People file decides what others see, while they watch. */
  async share({ user, server }) {
    const ada = await user('demo-ada')
    const cem = await user('demo-cem', '#join=' + server.robot)
    const files = cem.getByRole('navigation', { name: 'Files' })
    await files.getByRole('link', { name: 'Tasks.list' }).waitFor()
    assert.equal(await files.getByRole('link', { name: 'Budget.note' }).count(), 0)
    assert.equal(await files.getByRole('link', { name: 'Groceries.list' }).count(), 0)

    await files.getByRole('img', { name: 'Shared by demo-ada, view only' }).waitFor()
    const own = ada.getByRole('navigation', { name: 'Files' })
    await own.getByRole('link', { name: 'Robot project' }).getByRole('img', { name: 'Shared with 2 people' }).waitFor()
    await own.getByRole('link', { name: 'Budget.note' }).getByRole('img', { name: 'Private' }).waitFor()
    await ada.goto(server.url + project + 'People.people')
    await ada.getByLabel('Budget.note', { exact: true }).selectOption('Can view')
    await ada.getByLabel('Tasks.list', { exact: true }).selectOption('Private')
    await files.getByRole('link', { name: 'Budget.note' }).click()
    await cem.getByText('Only Ada sees this file').waitFor()
    assert.equal(await cem.getByRole('textbox', { name: 'Budget.note' }).count(), 0)
    await files.getByRole('link', { name: 'Tasks.list' }).waitFor({ state: 'detached' })

    await ada.getByLabel('Access for demo-cem').selectOption('Can edit')
    await cem.goto(server.url + server.shared.slice(0, -1))
    await button(cem.getByRole('main'), 'New').waitFor()
    assert.deepEqual(JSON.parse(readFileSync(server.files('demo-ada', 'Robot project', 'People.people'), 'utf8')), {
      people: { 'demo-bob': 'edit', 'demo-cem': 'edit' }, shares: { 'Budget.note': 'view', 'Plan.md': 'view', 'Tasks.list': 'none' },
    })

    await ada.getByLabel('Username to add').fill('nobody-here')
    await button(ada, 'Add').click()
    await ada.getByRole('alert').getByText('No account is called').waitFor()
    await button(ada, 'Remove demo-cem').click()
    await cem.getByText('You are not on the list').waitFor()

    await ada.goto(server.url + '#/')
    await create(ada, 'Folder', 'Party')
    await button(ada.getByRole('main'), 'Share').click()
    await ada.getByLabel('Username to add').fill('demo-cem')
    await ada.getByLabel('Access for the new person').selectOption('Can view')
    await button(ada, 'Add').click()
    const party = await ada.getByLabel('Folder ID', { exact: true }).textContent()
    await cem.goto(server.url + '#join=' + party.toLowerCase())
    await cem.getByRole('heading', { level: 1, name: /Party/ }).waitFor()
    await cem.getByRole('main').getByRole('link', { name: 'People', exact: true }).click()
    await button(cem, 'Leave this folder').click()
    await cem.getByText('You left the folder.').waitFor()
    await choose(ada, 'People.people', 'Stop sharing')
    await ada.waitForURL('**/#/Party')
    await button(ada.getByRole('main'), 'Share').waitFor()
  },

  /** Tasks as a list and as a board, stored as Markdown. */
  async tasks({ user, server }) {
    writeFileSync(server.files('demo-ada', 'Robot project', 'Tasks.list'), '- [ ] Order motors\n- [ ] Test the battery @demo-ada due:2030-01-02\n- [ ] Print the wheels !low\n- [x] Pick a frame\n')
    const ada = await user('demo-ada', project + 'Tasks.list')
    const bob = await user('demo-bob', '#join=' + server.robot)
    await bob.getByRole('main').getByRole('link', { name: 'Tasks.list' }).click()
    await button(ada, 'Add a task').click()
    await ada.getByRole('textbox', { name: 'Add a task' }).fill('Paint the frame !high @demo-bob due:2030-02-01')
    await ada.keyboard.press('Enter')
    const row = bob.getByRole('listitem').filter({ hasText: 'Paint the frame' })
    await button(row, 'demo-bob').waitFor()
    await row.getByRole('checkbox').click()
    await ada.getByRole('checkbox', { name: 'Paint the frame', checked: true }).waitFor()

    await ada.getByText('Board', { exact: true }).click()
    await ada.getByRole('region', { name: 'To do' }).getByRole('button', { name: /Print/ }).dragTo(ada.getByRole('region', { name: 'Doing' }))
    await ada.getByRole('region', { name: 'Doing' }).getByRole('button', { name: /Print/ }).click()
    await ada.getByLabel('Note', { exact: true }).fill('Black\n- [ ] not a task')
    await ada.getByLabel('Priority').selectOption('Normal')
    await button(ada, 'Close').click()
    await ada.getByRole('dialog').waitFor({ state: 'detached' })
    await ada.getByRole('button', { name: 'Add to Doing' }).click()
    await ada.keyboard.type('Sand the edges')
    await ada.keyboard.press('Enter')
    await ada.getByRole('region', { name: 'Doing' }).getByRole('button', { name: 'Sand the edges' }).waitFor()

    await ada.getByText('Calendar', { exact: true }).click()
    const day = ada.locator('.days > li[data-outside=false]').nth(9)
    await day.getByRole('button', { name: /Add a task on/ }).click()
    await ada.keyboard.type('Demo day')
    await ada.keyboard.press('Enter')
    await day.getByRole('button', { name: 'Demo day' }).waitFor()
    await ada.getByRole('button', { name: 'Demo day' }).dragTo(ada.locator('.days > li[data-outside=false]').nth(11))
    await ada.locator('.days > li[data-outside=false]').nth(11).getByRole('button', { name: 'Demo day' }).waitFor()
    await ada.getByText('List', { exact: true }).click()
    await ada.getByLabel('Filter tasks').fill('@demo-bob paint')
    assert.equal(await ada.getByRole('checkbox').count(), 1)
    await ada.getByLabel('Filter tasks').fill('')
    // Each sees which task the other one is at, in every view.
    await ada.locator('.top .others').getByText('demo-bob', { exact: true }).waitFor()
    await button(bob, 'Order motors').click()
    await ada.getByRole('listitem').filter({ hasText: 'Order motors' }).getByTitle('demo-bob is here').waitFor()
    await ada.getByText('Board', { exact: true }).click()
    await ada.getByRole('region', { name: 'To do' }).getByTitle('demo-bob is here').waitFor()
    await ada.getByText('List', { exact: true }).click()
    await bob.keyboard.press('Escape')
    await bob.getByLabel('Filter tasks').focus()
    await ada.getByTitle('demo-bob is here').waitFor({ state: 'detached' })
    // A click on the title changes it in place. Enter goes on with a new task below it.
    await button(ada, 'Sand the edges').click()
    await ada.getByLabel('Title').fill('Sand all edges !low')
    await ada.keyboard.press('Enter')
    await button(ada.locator('form'), 'Assign to someone').click()
    for (const person of ['demo-bob', 'demo-ada']) {await button(ada.getByRole('group', { name: 'Assigned to' }), person).click()}
    await ada.keyboard.press('Escape')
    await ada.getByRole('textbox', { name: 'Add a task' }).click()
    await ada.keyboard.type('Buy paint')
    await ada.keyboard.press('Enter')
    await ada.keyboard.press('Escape')
    const paint = ada.getByRole('listitem').filter({ has: ada.getByRole('checkbox', { name: 'Buy paint' }) })
    await button(paint, 'demo-bob, demo-ada').waitFor()
    await paint.hover()
    await button(paint, 'Add a date').click()
    await ada.getByRole('button', { name: /^Tomorrow/ }).click()
    await button(paint, 'Due Tomorrow').waitFor()
    await button(paint, 'Buy paint').click()
    await ada.keyboard.type(' and more')
    await ada.keyboard.press('Escape')
    await button(paint, 'Buy paint').waitFor()
    // A pasted list becomes several tasks.
    await button(ada, 'Add a task').click()
    await ada.getByRole('textbox', { name: 'Add a task' }).evaluate(input => {
      const data = new DataTransfer()
      data.setData('text', '- [ ] Pasted one\n- Pasted two')
      input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
    })
    await ada.getByRole('checkbox', { name: 'Pasted two' }).waitFor()
    await ada.keyboard.press('Escape')
    const written = readFileSync(server.files('demo-ada', 'Robot project', 'Tasks.list'), 'utf8')
    assert.match(written, /- \[\/\] Sand all edges !low\n- \[ \] Buy paint @demo-bob @demo-ada due:\S+\n- \[ \] Demo day due:\S+\n- \[ \] Pasted one\n- \[ \] Pasted two\n$/)
    for (const task of ['Pasted one', 'Pasted two', 'Buy paint', 'Demo day', 'Sand all edges']) {
      await choose(ada, task, 'Delete')
      await ada.getByRole('checkbox', { name: task }).waitFor({ state: 'detached' })
    }
    await choose(ada, 'Print the wheels', 'Move up')
    // A menu closes when its row moves, so the next one waits for that.
    await ada.waitForFunction(() => {
      const titles = [...document.querySelectorAll('.tasks input[type=checkbox]')].map(box => box.getAttribute('aria-label'))
      return titles.indexOf('Print the wheels') < titles.indexOf('Test the battery')
    })
    await choose(ada, 'Test the battery', 'Delete')
    await button(ada, 'Undo').click()
    await ada.getByRole('checkbox', { name: 'Test the battery' }).waitFor()
    const text = readFileSync(server.files('demo-ada', 'Robot project', 'Tasks.list'), 'utf8')
    assert.match(text, /- \[\/\] Print the wheels\n {4}Black\n {4}- \\\[ \] not a task\n- \[ \] Test the battery @demo-ada due:/)
    assert.match(text, /- \[x\] Paint the frame !high @demo-bob due:2030-02-01\n$/)
  },
  async outline({ user, server }) {
    const path = server.files('demo-ada', 'Robot project', 'Tasks.list')
    writeFileSync(path, '- [ ] Order\n- [ ] Test\n- [ ] Print\n')
    const ada = await user('demo-ada', project + 'Tasks.list')
    const onDisk = async text => {
      for (let wait = 0; wait < 50 && readFileSync(path, 'utf8') !== text; wait++) {await ada.waitForTimeout(100)}
      assert.equal(readFileSync(path, 'utf8'), text)
    }
    const check = name => ada.getByRole('checkbox', { name, exact: true })
    await choose(ada, 'Order', 'Add a subtask')
    for (const word of ['Compare', 'Send !high']) {
      await ada.getByRole('textbox', { name: 'Add a subtask' }).fill(word)
      await ada.keyboard.press('Enter')
    }
    await check('Send').waitFor()
    await ada.keyboard.press('Escape')
    await check('Compare').click()
    const count = ada.getByRole('button', { name: /subtasks of Order done/ })
    await count.filter({ hasText: '1/2' }).click()
    await check('Compare').waitFor({ state: 'detached' })
    // The filter finds what is folded.
    await ada.getByLabel('Filter tasks').fill('compare')
    await check('Compare').waitFor()
    assert.equal(await ada.getByRole('checkbox').count(), 2)
    await ada.getByLabel('Filter tasks').fill('')
    await count.click()

    await button(ada, 'Add a section').click()
    await ada.getByLabel('Name of the new section').fill('Later')
    await ada.keyboard.press('Enter')
    await button(ada, 'Add a task to Later').click()
    await ada.getByRole('textbox', { name: 'Add a task to Later' }).fill('Paint')
    await ada.keyboard.press('Enter')
    await ada.keyboard.press('Escape')
    await ada.getByRole('listitem').filter({ has: check('Order') }).dragTo(ada.getByRole('heading', { name: 'Later' }))
    await onDisk('- [ ] Test\n- [ ] Print\n\n## Later\n\n- [ ] Paint\n- [ ] Order\n    - [x] Compare\n    - [ ] Send !high\n')
    await choose(ada, 'Print', 'Put under “Test”')
    await onDisk('- [ ] Test\n    - [ ] Print\n\n## Later\n\n- [ ] Paint\n- [ ] Order\n    - [x] Compare\n    - [ ] Send !high\n')
    await choose(ada, 'Order', 'Delete')
    await check('Order').waitFor({ state: 'detached' })
    await button(ada, 'Undo').click()
    await check('Send').waitFor()

    await button(ada.getByRole('heading', { name: 'Later' }), 'Later').click()
    await ada.getByLabel('New name for Later').fill('Soon')
    await ada.keyboard.press('Enter')
    await ada.getByText('Board', { exact: true }).click()
    await ada.getByRole('button', { name: /Order.*Soon.*1\/2/ }).click()
    const panel = ada.getByRole('dialog')
    await button(panel, 'Add a subtask').click()
    await ada.keyboard.type('Unpack')
    await ada.keyboard.press('Enter')
    await ada.keyboard.press('Escape')
    await panel.getByRole('checkbox', { name: 'Unpack' }).waitFor()
    await panel.getByLabel('Section').selectOption('None')
    await onDisk('- [ ] Test\n    - [ ] Print\n- [ ] Order\n    - [x] Compare\n    - [ ] Send !high\n    - [ ] Unpack\n\n## Soon\n\n- [ ] Paint\n')
  },

  /** Your tasks from every list on one page. */
  async mine({ user, server }) {
    const path = server.files('demo-ada', 'Robot project', 'Tasks.list')
    writeFileSync(path, '- [ ] Order motors\n- [ ] Old thing @demo-bob due:2020-01-02\n- [ ] For Ada @demo-ada\n  - [ ] Her part\n- [ ] Both of us @demo-ada @demo-bob\n')
    const bob = await user('demo-bob', '#join=' + server.robot)
    await bob.getByRole('main').getByRole('link', { name: 'Tasks.list' }).waitFor()
    await bob.getByRole('link', { name: 'My tasks' }).click()
    await bob.getByLabel('Filter tasks').fill('robot project/tasks')
    await bob.getByRole('checkbox', { name: 'Both of us' }).waitFor()
    await bob.getByRole('region', { name: 'Late' }).getByRole('checkbox', { name: 'Old thing' }).waitFor()
    assert.equal(await bob.getByRole('checkbox').count(), 2)
    await bob.getByLabel('Filter tasks').fill('')

    // Changes here are changes in the list, and the other way around.
    await button(bob, 'Both of us').click()
    await bob.getByLabel('Title').fill('Both of us today')
    await bob.keyboard.press('Enter')
    const both = bob.getByRole('listitem').filter({ has: bob.getByRole('checkbox', { name: 'Both of us today' }) })
    await both.hover()
    await button(both, 'Add a date').click()
    await bob.getByRole('button', { name: /^Today/ }).click()
    await bob.getByRole('region', { name: 'Today' }).getByRole('checkbox', { name: 'Both of us today' }).waitFor()
    await bob.getByRole('checkbox', { name: 'Old thing' }).click()
    await bob.getByText(/^Done/).click()
    await bob.getByRole('checkbox', { name: 'Old thing', checked: true }).waitFor()
    writeFileSync(path, readFileSync(path, 'utf8') + '- [ ] Just for Bob @demo-bob\n')
    await bob.getByRole('region', { name: 'No date' }).getByRole('checkbox', { name: 'Just for Bob' }).waitFor()

    // A new task goes into the chosen list, and is yours in a list of others.
    await button(bob, 'Add a task for today').click()
    await bob.getByLabel('List for the new task').selectOption({ label: 'Robot project/Tasks' })
    await bob.getByRole('textbox', { name: 'Add a task for today' }).fill('Call the shop')
    await bob.keyboard.press('Enter')
    await bob.getByRole('region', { name: 'Today' }).getByRole('checkbox', { name: 'Call the shop' }).waitFor()
    assert.match(readFileSync(path, 'utf8'), /- \[x\] Old thing .*\n[^]*Both of us today @demo-ada @demo-bob due:\S+\n[^]*Call the shop @demo-bob due:\S+\n/)
    await bob.keyboard.press('Escape')

    // Ada shares this folder, so what belongs to nobody is not hers.
    const ada = await user('demo-ada', '#tasks')
    await ada.getByRole('checkbox', { name: 'For Ada' }).waitFor()
    await ada.getByRole('checkbox', { name: 'Both of us today' }).waitFor()
    for (const name of ['Order motors', 'Her part', 'Just for Bob']) {assert.equal(await ada.getByRole('checkbox', { name }).count(), 0)}
    await ada.getByRole('link', { name: 'Robot project/Tasks' }).first().click()
    await ada.getByRole('checkbox', { name: 'Order motors' }).waitFor()
  },

  /** Two people type in one text at the same time. Nobody's words disappear. */
  async text({ user, server }) {
    const ada = await user('demo-ada')
    await create(ada, 'Document', 'Draft')
    await ada.getByRole('textbox', { name: 'Draft.md' }).fill('# Hello\n\n**Bold** <img src=x onerror=alert(1)> [no](javascript:alert(1))')
    await ada.getByText('Saved', { exact: true }).waitFor()
    await ada.getByText('Read', { exact: true }).click()
    await ada.getByRole('heading', { level: 2, name: 'Hello' }).waitFor()
    assert.equal(await ada.locator('article img, article a').count(), 0)

    await ada.getByText('Edit', { exact: true }).click()
    const path = server.files('demo-ada', 'Draft.md')
    writeFileSync(path, 'Changed on disk')
    await ada.waitForFunction(() => document.querySelector('textarea').value === 'Changed on disk')

    // Two people type at the same time, in different places and in the same one.
    const plan = server.files('demo-ada', 'Robot project', 'Together.note')
    writeFileSync(plan, 'Ada:\n\nBob:\n')
    const bob = await user('demo-bob', '#join=' + server.robot)
    await bob.getByRole('main').getByRole('link', { name: 'Together.note' }).click()
    await ada.goto(new URL(project + 'Together.note', ada.url()).href)
    const fields = [ada, bob].map(page => page.getByRole('textbox', { name: 'Together.note' }))
    await Promise.all([typeAt(fields[0], 'Ada:', ' the robot should find its way home'), typeAt(fields[1], 'Bob:', ' and it should not fall down the stairs')])
    const both = 'Ada: the robot should find its way home\n\nBob: and it should not fall down the stairs\n'
    for (const page of [ada, bob]) {await page.waitForFunction(text => document.querySelector('textarea').value === text, both)}
    // Each sees where the other one is.
    for (const [page, name] of [[ada, 'demo-bob'], [bob, 'demo-ada']]) {
      await page.locator('.cursor').getByText(name, { exact: true }).waitFor({ state: 'attached' })
      await page.locator('.others').getByText(name, { exact: true }).waitFor()
    }
    assert.match(await placeOf(ada), /down the stairs$/)
    assert.match(await placeOf(bob), /way home$/)
    // Each one's undo takes back only their own words.
    await ada.keyboard.press('Control+z')
    await bob.waitForFunction(text => document.querySelector('textarea').value.length < text.length, both)
    assert.match(await fields[1].inputValue(), /\n\nBob: and it should not fall down the stairs\n$/)
    await ada.keyboard.press('Control+Shift+z')
    await bob.waitForFunction(text => document.querySelector('textarea').value === text, both)
    await Promise.all([typeAt(fields[0], 'stairs', ' one two three'), typeAt(fields[1], 'stairs', ' 1 2 3 4 5 6')])
    await ada.waitForFunction(() => document.querySelector('textarea').value.length === 111)
    await bob.waitForFunction(text => document.querySelector('textarea').value === text, await fields[0].inputValue())
    assert.match(await fields[0].inputValue(), / one two three/)
    await ada.getByText('Saved', { exact: true }).waitFor()
    assert.equal(readFileSync(plan, 'utf8'), await fields[0].inputValue())
    // What one person does shows at once for the other.
    const started = Date.now()
    await fields[0].pressSequentially('!')
    await bob.waitForFunction(() => document.querySelector('textarea').value.includes('!'))
    assert.ok(Date.now() - started < 1500, 'It took ' + (Date.now() - started) + ' ms')

    await ada.goto(new URL('#/Draft.md', ada.url()).href)
    await bob.locator('.others').waitFor({ state: 'detached' })
    await ada.getByText('Edit', { exact: true }).click()
    // Leaving right after typing still saves.
    await ada.getByRole('textbox', { name: 'Draft.md' }).fill('Last words')
    await ada.getByRole('link', { name: 'Root folder' }).first().click()
    await ada.waitForTimeout(500)
    assert.equal(readFileSync(path, 'utf8'), 'Last words')
  },

  /** Messages, attachments and a call between two people. */
  async chat({ user, server }) {
    const ada = await user('demo-ada', project + 'General.chat')
    const bob = await user('demo-bob', '#join=' + server.robot)
    await bob.getByRole('main').getByRole('link', { name: 'General.chat' }).click()
    const cem = await user('demo-cem', '#join=' + server.robot)
    await cem.getByRole('main').getByRole('link', { name: 'General.chat' }).click()
    await ada.getByLabel('Message', { exact: true }).fill('Lunch?')
    await bob.getByText('demo-ada is typing…').waitFor()
    await ada.keyboard.press('Enter')
    await bob.getByText('Lunch?').waitFor()
    await bob.getByText('demo-ada is typing…').waitFor({ state: 'detached' })
    await cem.getByText('Lunch?').waitFor()
    await cem.getByText('You can read this chat').waitFor()
    await bob.locator('input[type=file]').setInputFiles('public/icon.svg')
    await ada.getByRole('button', { name: /icon\.svg/ }).waitFor()
    assert.ok(existsSync(server.files('demo-ada', 'Robot project', 'General.chat', 'icon.svg')))
    await ada.locator('input[type=file]').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
    await bob.getByRole('img', { name: 'dot.png' }).waitFor()

    await button(ada, 'Start call').click()
    await button(bob, 'Join call').click()
    await button(bob, 'Camera off').click()
    await ada.waitForFunction(() => document.querySelector('video[aria-label="demo-bob"]')?.videoWidth > 0)
    await button(ada, 'Leave').click()
    await bob.getByText('Nobody else is here yet.').waitFor()
  },

  /** A folder ID or link, with and without a password, and the list of folders on a second device. */
  async connect({ user, server, visit }) {
    const ada = await user('demo-ada', project + 'People.people')
    const id = await ada.getByLabel('Folder ID', { exact: true }).textContent()
    assert.equal(id, server.robot)
    const eve = await visit()
    await signUp(eve, 'eve-new')
    const main = eve.getByRole('main')
    await main.getByRole('button', { name: /^Connect to a folder/ }).last().click()
    await eve.keyboard.type('1234')
    await eve.keyboard.press('Enter')
    await eve.getByRole('alert').getByText('looks like').waitFor()
    await main.getByLabel('Folder ID or link').fill(id.replace('-', ' ').toLowerCase())
    await eve.keyboard.press('Enter')
    await main.getByText('You are not on the list').waitFor()

    await ada.getByLabel('Folder password').fill('open sesame')
    await button(ada, 'Set').click()
    await main.getByText('This folder has a password').waitFor()
    await main.getByLabel('Folder password').fill('wrong one')
    await button(main, 'Open').click()
    await eve.getByRole('alert').getByText('not the password').waitFor()
    await main.getByLabel('Folder password').fill('open sesame')
    await button(main, 'Open').click()
    await main.getByRole('heading', { level: 1, name: /Robot project/ }).waitFor()
    await main.getByText('view only').waitFor()
    await ada.getByLabel('Access for eve-new').waitFor()
    assert.ok(!readFileSync(server.files('demo-ada', 'My files.server'), 'utf8').includes('sesame'))

    // The list of folders goes to another device as a file.
    await eve.goto(server.url + '#/Connected.folders')
    await main.getByText(id).waitFor()
    const [file] = await Promise.all([eve.waitForEvent('download'), button(main, 'Download').click()])
    assert.equal(file.suggestedFilename(), 'Connected.folders')
    const second = await visit()
    await second.getByLabel('Username').fill('eve-new')
    await second.getByLabel('Password').fill('a long enough password')
    await button(second, 'Sign in').click()
    await button(second, 'Choose your folder').waitFor()
    await second.evaluate(text => {
      const data = new DataTransfer()
      data.items.add(new File([text], 'Connected.folders'))
      document.querySelector('.folder').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
    }, readFileSync(await file.path(), 'utf8'))
    await second.getByRole('main').getByRole('link', { name: 'Robot project' }).waitFor()

    // Someone who is removed stays out, although they know the password.
    await button(ada, 'Remove eve-new').click()
    await second.getByRole('main').getByText('No access').waitFor()
    await choose(second, 'Robot project', 'Remove from my root folder')
    await second.getByRole('main').getByRole('link', { name: 'Robot project' }).waitFor({ state: 'detached' })
    await second.goto(server.url + '#join=1111-1111')
    await second.getByRole('alert').getByText('No folder has the ID').waitFor()
  },

  /** An address, a link for a forgotten password, and what a new key means for folders and servers. */
  async email({ user, server, visit, port }) {
    const ada = await user('demo-ada', project + 'People.people')
    const eve = await visit({ viewport: { width: 320, height: 700 } })
    const main = eve.getByRole('main')
    await signUp(eve, 'eve-new')
    await eve.goto(server.url + '#account')
    await button(main, 'Add an email…').click()
    await main.getByRole('textbox', { name: 'Email' }).fill('eve@example.com')
    await main.getByLabel('Current password').fill(secret)
    await button(main, 'Save').last().click()
    await main.getByText('is not confirmed yet').waitFor()
    const confirm = await server.link('Confirm your email address')
    await eve.goto(confirm)
    await button(eve, 'Yes, it is mine').click()
    await button(eve, 'Go on').click()
    assert.equal(new URL(eve.url()).hash, '#/')
    await eve.goto(server.url + '#account')
    await main.getByLabel('Tell me when someone shares').waitFor()

    await ada.getByLabel('Username to add').fill('eve-new')
    await button(ada, 'Add').click()
    await eve.goto(await server.link('demo-ada shared a folder with you'))
    await button(main, 'Add Robot project').click()
    await main.getByRole('link', { name: 'Tasks.list' }).waitFor()
    const home = await server.add('eve', port + 60)
    await eve.goto(server.url + '#setup=' + await keyOf(home) + '&address=' + encodeURIComponent('http://localhost:' + (port + 60)))
    await button(main, 'Connect').click()
    await main.getByText('Folders this server shares').waitFor()

    // On another computer, with neither the password nor the code.
    const other = await visit()
    await button(other, 'I forgot my password').click()
    await button(other, 'I do not have the code').click()
    await other.getByLabel('Username or email').fill('eve@example.com')
    await button(other, 'Send me a link').click()
    await other.getByText('a link is on its way').waitFor()
    const reset = await server.link('Choose a new password')
    await other.goto(reset)
    await other.getByLabel('New password').fill('another long password')
    await button(other, 'Set the new password').click()
    await other.getByLabel('I have kept it').check()
    await button(other, 'Go on').click()
    await button(other, 'Not now').click()
    assert.equal(new URL(other.url()).hash, '#/')
    await server.link('Your password was changed')
    await button(eve, 'Sign in').waitFor()

    // The folder opens again once its owner accepted the new key.
    await other.goto(server.url + '#join=' + server.robot)
    await other.getByText('This server knows you by another key').waitFor()
    await ada.reload()
    const row = ada.getByRole('listitem').filter({ hasText: 'eve-new' })
    await button(row, 'Look at it… eve-new').click()
    assert.equal(await ada.getByLabel('Code of eve-new').textContent(), await other.getByLabel('Your code').textContent())
    await button(row, 'It is the same').click()
    await other.getByRole('main').getByRole('link', { name: 'Tasks.list' }).waitFor()

    // Her own server takes the new key after she enters the one it shows.
    await home.stop()
    const again = await server.add('eve', port + 60)
    await other.goto(server.url + '#/')
    await other.getByRole('main').getByRole('link', { name: /\.server$/ }).click()
    await other.getByLabel('Key of the server').fill(await keyOf(again))
    await button(other, 'Connect').click()
    await other.getByText('Folders this server shares').waitFor()

    await other.goto(server.url)
    await other.goto(reset)
    await other.getByLabel('New password').fill('another long password')
    await button(other, 'Set the new password').click()
    await other.getByRole('alert').getByText('used already').waitFor()
  },

  /** Being added by name, a link for one person, comparing codes, and a forgotten password. */
  async trust({ user, server, visit }) {
    const ada = await user('demo-ada', project + 'People.people')
    await ada.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    const eve = await visit()
    const code = await signUp(eve, 'eve-new')
    const main = eve.getByRole('main')
    await ada.getByLabel('Username to add').fill('eve-new')
    await button(ada, 'Add').click()
    await main.getByText('demo-ada shares the folder Robot project with you.').waitFor()
    await eve.getByRole('link', { name: 'New for you' }).waitFor()
    await button(main, 'Add Robot project').click()
    await main.getByRole('link', { name: 'Tasks.list' }).waitFor()
    await eve.getByRole('link', { name: 'New for you' }).waitFor({ state: 'detached' })

    await eve.goto(server.url + '#account')
    const own = await eve.getByRole('status', { name: 'Your code' }).textContent()
    const row = ada.getByRole('listitem').filter({ hasText: 'eve-new' })
    await row.getByText('Not confirmed').waitFor()
    await button(row, 'Confirm… eve-new').click()
    assert.equal(await ada.getByLabel('Code of eve-new').textContent(), own)
    await button(row, 'It is the same').click()
    await row.getByText('Not confirmed').waitFor({ state: 'detached' })

    // The link works for the first person who opens it, and brings them straight to the folder.
    await ada.getByLabel('What the link gives').selectOption('view')
    await button(ada, 'Copy a personal link').click()
    await ada.getByText('Not used yet').waitFor()
    const link = await ada.evaluate(() => navigator.clipboard.readText())
    const fay = await visit()
    await fay.goto(link)
    await signUp(fay, 'fay-new')
    await fay.getByRole('main').getByRole('link', { name: 'Tasks.list' }).waitFor()
    await ada.getByLabel('Access for fay-new').waitFor()
    await ada.getByText('Not used yet').waitFor({ state: 'detached' })
    const gus = await visit()
    await gus.goto(link)
    await signUp(gus, 'gus-new')
    await gus.getByRole('alert').getByText('used already').waitFor()

    // The recovery code brings the same key back, so nobody has to do anything.
    await button(eve, 'Sign out').click()
    await button(eve, 'I forgot my password').click()
    await eve.getByLabel('Username').fill('eve-new')
    await eve.getByLabel('Recovery code').fill('11111-11111-11111-11111-11111')
    await eve.getByLabel('New password').fill('something else entirely')
    await button(eve, 'Set the new password').click()
    await eve.getByRole('alert').getByText('Wrong username or recovery code.').waitFor()
    await eve.getByLabel('Recovery code').fill(code.toLowerCase().replaceAll('-', ' '))
    await button(eve, 'Set the new password').click()
    await eve.goto(server.url + '#account')
    assert.equal(await eve.getByRole('status', { name: 'Your code' }).textContent(), own)
    await eve.goto(server.url + '#/')
    await main.getByRole('link', { name: 'Robot project' }).click()
    await main.getByRole('link', { name: 'Tasks.list' }).waitFor()

    // A server of someone else in the place of the right one gets nothing.
    await eve.evaluate(() => {
      const name = 'uduzgak.folders.eve-new'
      localStorage.setItem(name, localStorage.getItem(name).replace(/"key": "[^"]+"/, '"key": "11111-11111-11111-11111-11111"'))
    })
    await eve.reload()
    await main.getByText('does not prove that it belongs to demo-ada').waitFor()
    await ada.goto(server.url + '#account')
    assert.equal(await main.getByLabel('Code of the owner').textContent(), await ada.getByRole('status', { name: 'Your code' }).textContent())
    await button(main, 'Yes, it is their code').click()
    await main.getByRole('link', { name: 'Tasks.list' }).waitFor()
  },

  /** A server of its own: set up by its link, chosen for a folder, turned off and on again. */
  async servers({ user, server, port }) {
    const ada = await user('demo-ada')
    const main = ada.getByRole('main')
    const bob = await user('demo-bob', '#join=' + server.robot)
    await bob.getByRole('heading', { level: 1, name: /Robot project/ }).waitFor()
    let lab = await server.add('lab', port + 50)
    await ada.goto(await lab.prints(/http\S+#setup=\S+/))
    await main.getByText('Only continue if you started it yourself').waitFor()
    await main.getByLabel('Name', { exact: true }).fill('Attic')
    await button(main, 'Connect').click()
    await main.getByLabel('Folder to share').waitFor()

    await ada.goto(server.url + project + 'People.people')
    await ada.getByLabel('Shared through').selectOption('Attic')
    await ada.getByText('The old server keeps a copy in its trash.').waitFor()
    assert.equal(await ada.getByLabel('Folder ID', { exact: true }).textContent(), server.robot)
    const files = (...path) => join(server.directory, 'lab', 'files', ...path)
    assert.deepEqual(readdirSync(files('Robot project')).sort(), ['Budget.note', 'General.chat', 'Hardware', 'Meetings', 'People.people', 'Plan.md', 'Software', 'Tasks.list'])
    assert.ok(!existsSync(server.files('demo-ada', 'Robot project')))
    // Bob does nothing. The folder comes back from its new server.
    await bob.waitForURL(url => /@.*Robot%20project/.test(url.hash) && !url.hash.startsWith(server.shared.slice(0, -1)))
    await bob.getByRole('main').getByRole('link', { name: 'Tasks.list' }).click()
    await button(bob, 'Add a task to Build').click()
    await bob.keyboard.type('Written by Bob')
    await bob.keyboard.press('Enter')
    await bob.getByRole('checkbox', { name: 'Written by Bob' }).waitFor()
    assert.match(readFileSync(files('Robot project', 'Tasks.list'), 'utf8'), /Written by Bob/)

    await ada.goto(server.url + '#/')
    await main.getByRole('link', { name: 'Attic.server' }).click()
    await button(main, 'Stop sharing /Robot project').click()
    await bob.getByText('not shared right now').waitFor()
    await main.getByLabel('Folder to share').fill('robot project')
    await button(main, 'Add').click()
    await bob.getByRole('checkbox', { name: 'Written by Bob' }).waitFor()
    await main.getByLabel(/Keep what I create/).click()
    await ada.goto(server.url + '#/')
    await create(ada, 'Note', 'On the lab server')
    assert.ok(existsSync(files('On the lab server.note')))

    // One server that is off leaves the rest of the root folder alone.
    await ada.getByRole('textbox', { name: 'On the lab server.note' }).fill('Before')
    await ada.getByText('Saved', { exact: true }).waitFor()
    await lab.stop()
    // What someone types meanwhile is kept, and saved when the server is back.
    await ada.getByRole('textbox', { name: 'On the lab server.note' }).fill('Typed while it was off')
    await ada.getByText('Not saved').waitFor()
    await ada.getByRole('navigation').getByText('Offline').waitFor()
    assert.equal(await ada.getByRole('textbox', { name: 'On the lab server.note' }).inputValue(), 'Typed while it was off')
    await bob.getByRole('alert').getByText('Cannot reach the server').first().waitFor()
    await bob.getByRole('checkbox', { name: 'Written by Bob' }).waitFor()
    await bob.getByRole('main').getByRole('link', { name: 'Robot project' }).click()
    await bob.getByText('does not answer').waitFor()
    lab = await server.add('lab', port + 50)
    await button(bob, 'Try again').click()
    await bob.getByRole('main').getByRole('link', { name: 'Tasks.list' }).waitFor()

    await ada.getByText('Saved', { exact: true }).waitFor()
    assert.equal(readFileSync(files('On the lab server.note'), 'utf8'), 'Typed while it was off')

    // A server that lost its settings is the same one again, once its owner enters the key it shows.
    await lab.stop()
    rmSync(join(server.directory, 'lab', 'settings', 'server.json'))
    lab = await server.add('lab', port + 50)
    const key = await keyOf(lab)
    await ada.goto(server.url + '#/')
    await main.getByRole('link', { name: 'Attic.server' }).click()
    await main.getByLabel('Key of the server').fill(key)
    await button(main, 'Connect').click()
    await main.getByText('Folders this server shares').waitFor()
    await button(main, 'Stop sharing /Robot project').waitFor()
    await bob.getByRole('main').getByRole('link', { name: 'Tasks.list' }).waitFor()

    // Sharing a new folder on the lab server through the server file.
    await ada.goto(server.url + '#/')
    await create(ada, 'Folder', 'Second')
    await ada.goto(server.url + '#/')
    await main.getByRole('link', { name: 'Attic.server' }).click()
    await main.getByLabel('Folder to share').fill('/Second/')
    await button(main, 'Add').click()
    await main.getByRole('listitem').filter({ hasText: 'Second' }).getByRole('link', { name: 'People' }).click()
    await ada.getByLabel('Folder ID', { exact: true }).waitFor()
  },

  /** What the demo shows each person right after signing in. */
  async demo({ user }) {
    const [ada, bob, cem, dia] = await Promise.all(['demo-ada', 'demo-bob', 'demo-cem', 'demo-dia'].map(name => user(name)))
    await Promise.all([
      row(ada, /Competition.*1 person/).waitFor(), row(ada, /Band.*From demo-bob/).waitFor(),
      row(bob, /Competition.*From demo-ada/).waitFor(), row(bob, /Robot project.*From demo-ada/).waitFor(),
      row(cem, /Band.*From demo-bob/).waitFor(), row(dia, /Password/).waitFor(), row(dia, /No access/).waitFor(),
    ])
    await ada.getByRole('navigation', { name: 'Files' }).getByRole('link', { name: 'Menu.md' }).click()
    await ada.getByRole('cell', { name: 'Espresso' }).waitFor()
    await ada.getByRole('navigation', { name: 'Files' }).getByRole('link', { name: 'Start here.md' }).first().click()
    await row(dia, /Café opening.*From demo-ada/).waitFor()
    await row(dia, /Password/).getByRole('link').click()
    await dia.getByLabel('Folder password').fill('robots-2027')
    await button(dia, 'Open').click()
    await dia.getByRole('main').getByRole('link', { name: 'Arena.png' }).click()
    await dia.getByRole('img', { name: 'Arena.png' }).waitFor()
    // Cem views the project, but edits one folder in it.
    const tree = cem.getByRole('navigation', { name: 'Files' })
    await tree.getByRole('link', { name: 'Hardware' }).click()
    await button(cem.getByRole('main'), 'New').waitFor()
    await tree.getByRole('link', { name: 'Software' }).click()
    await cem.getByRole('heading', { level: 1, name: /Software/ }).waitFor()
    assert.equal(await button(cem.getByRole('main'), 'New').count(), 0)
    await tree.getByRole('link', { name: 'Rehearsals.chat' }).click()
    await cem.getByText('A bit slower maybe').waitFor()
    await ada.getByRole('navigation', { name: 'Files' }).getByRole('link', { name: 'General.chat' }).click()
    await ada.getByRole('img', { name: 'Frame sketch.png' }).waitFor()
  },

  /** Files in a folder on this computer, first without a server, then with one that gets a copy of what is shared. */
  async local({ visit, user, server, port }) {
    const page = await visit()
    // The dialog of the browser cannot be clicked here, so this folder of the browser stands in for one on the disk.
    await page.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('uduzgak', { create: true })
      const query = FileSystemHandle.prototype.queryPermission
      FileSystemHandle.prototype.queryPermission = function(options) {return window.locked ? Promise.resolve('prompt') : query.call(this, options)}
      FileSystemHandle.prototype.requestPermission = () => {
        window.locked = false
        return Promise.resolve('granted')
      }
      window.locked = localStorage.getItem('locked') === 'yes'
    })
    /** What is really in the folder. */
    const onDisk = (...path) => page.evaluate(async names => {
      let folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('uduzgak')
      try {
        for (const name of names.slice(0, -1)) {folder = await folder.getDirectoryHandle(name)}
        if (!names.length) {
          const found = []
          for await (const name of folder.keys()) {found.push(name)}
          return found.filter(name => !name.startsWith('.')).sort()
        }
        return await (await (await folder.getFileHandle(names.at(-1))).getFile()).text()
      } catch {return undefined}
    }, path)
    const until = async (check, what) => {
      for (let tries = 0; tries < 60; tries++) {
        if (await check()) {return}
        await page.waitForTimeout(200)
      }
      throw new Error('Never happened: ' + what)
    }
    const main = page.getByRole('main')
    const tree = page.getByRole('navigation', { name: 'Files' })
    await page.reload()
    await button(page, 'Create an account').click()
    await page.getByLabel('Username').fill('eva')
    await page.getByLabel(/^Password/).fill('a long enough password')
    await page.getByLabel('Name (optional)').fill('Eva E')
    await button(page, 'Create account').click()
    await page.getByLabel('I have kept it').check()
    await button(page, 'Go on').click()

    // The next step is a folder. Skipping it leaves a clear way back.
    await button(page, 'Not now').click()
    await button(main, 'Choose a folder').waitFor()
    await button(page, 'Choose your folder').click()
    await button(main, 'Choose a folder').waitFor({ state: 'detached' })
    await main.getByRole('button', { name: /^Note/ }).last().click()
    await main.getByLabel('Name of the new note').waitFor()
    await page.keyboard.type('Diary')
    await page.keyboard.press('Enter')
    await page.getByRole('textbox', { name: 'Diary.note' }).fill('Only here')
    await page.getByText('Saved', { exact: true }).waitFor()
    assert.equal(await onDisk('Diary.note'), 'Only here')
    await page.goto(server.url + '#/')
    await create(page, 'Folder', 'Garden')
    await create(page, 'Task list', 'Plants')
    await button(page, 'Add a task').click()
    await page.keyboard.type('Water the roses !high')
    await page.keyboard.press('Enter')
    await page.getByRole('checkbox', { name: 'Water the roses' }).waitFor()
    assert.match(await onDisk('Garden', 'Plants.list'), /- \[ \] Water the roses !high/)
    await tree.getByRole('link', { name: 'Garden' }).click()
    await create(page, 'Chat', 'Talk')
    await page.getByLabel('Message', { exact: true }).fill('Hello from here')
    await button(page, 'Send').click()
    await page.getByRole('log').getByText('Hello from here').waitFor()
    // Renaming, deleting and undoing work without a server too.
    await page.goto(server.url + '#/')
    await choose(page, 'Garden', 'Rename')
    await page.keyboard.type('garden')
    await page.keyboard.press('Enter')
    await tree.getByRole('link', { name: 'garden', exact: true }).waitFor()
    assert.match(await onDisk('garden', 'Plants.list'), /roses/)
    await choose(page, 'garden', 'Delete')
    await tree.getByRole('link', { name: 'garden' }).waitFor({ state: 'detached' })
    await button(page, 'Undo').click()
    await tree.getByRole('link', { name: 'Plants.list' }).waitFor()

    // After a restart the browser may ask before it opens the folder again.
    await page.evaluate(() => localStorage.setItem('locked', 'yes'))
    await page.reload()
    await button(page, 'Open my files').click()
    await tree.getByRole('link', { name: 'Diary.note' }).waitFor()
    await page.evaluate(() => localStorage.removeItem('locked'))

    // A server starts as a file with its address. The key it shows connects it, and a wrong one does not.
    await create(page, 'Server', 'Home')
    await page.getByLabel('Address').fill('http://localhost:' + (port + 50))
    await page.getByLabel('Key').fill('11111-22222-33333-44444-55555')
    await until(async () => (await onDisk('Home.server'))?.includes('localhost:' + (port + 50)), 'the address in the file')
    await button(main, 'Connect').click()
    await main.getByRole('alert').getByText('Cannot reach the server').waitFor()
    const home = await server.add('home', port + 50)
    await button(main, 'Connect').click()
    await main.getByRole('alert').getByText('not the key of this server').waitFor()
    await page.getByLabel('Key').fill((await home.prints(/(\w{5}-){4}\w{5}/)).toLowerCase())
    await button(main, 'Connect').click()
    await main.getByLabel('Folder to share').waitFor()
    assert.deepEqual(await onDisk(), ['Diary.note', 'garden'])
    const files = (...path) => join(server.directory, 'home', 'files', ...path)
    assert.deepEqual(readdirSync(files()), ['Home.server'])
    // Adding a folder copies it there, and nothing else.
    await main.getByLabel('Folder to share').fill('/garden')
    await button(main, 'Add').click()
    await main.getByRole('link', { name: '/garden' }).waitFor()
    assert.deepEqual(readdirSync(files()).sort(), ['Home.server', 'garden'])
    assert.match(readFileSync(files('garden', 'Plants.list'), 'utf8'), /roses/)
    await main.getByRole('link', { name: 'People', exact: true }).click()
    await main.getByLabel('Username to add').fill('demo-bob')
    await button(main, 'Add').click()
    await main.getByLabel('Access for demo-bob').waitFor()
    const id = await main.getByLabel('Folder ID', { exact: true }).textContent()

    // What others change arrives in the folder.
    const bob = await user('demo-bob', '#join=' + id)
    await bob.getByRole('main').getByRole('link', { name: 'Plants.list' }).click()
    await button(bob, 'Add a task').click()
    await bob.keyboard.type('From Bob')
    await bob.keyboard.press('Enter')
    await until(async () => (await onDisk('garden', 'Plants.list'))?.includes('From Bob'), 'the copy of the list')
    assert.match(await onDisk('garden', 'Talk.chat', 'messages.jsonl'), /Hello from here/)
    assert.deepEqual(await onDisk(), ['Diary.note', 'garden'])

    // Any folder can be shared. The server and the others never learn where it is, and here it stays there.
    await page.goto(server.url + '#/')
    await create(page, 'Folder', 'Work')
    await create(page, 'Folder', 'Secret plans')
    await create(page, 'Folder', 'Boat')
    await create(page, 'Note', 'Sail')
    await page.getByRole('textbox', { name: 'Sail.note' }).fill('Blue')
    await page.getByText('Saved', { exact: true }).waitFor()
    await tree.getByRole('link', { name: 'Home.server' }).click()
    await main.getByLabel('Folder to share').fill('/work/secret plans/boat')
    await button(main, 'Add').click()
    await main.getByRole('link', { name: '/Work/Secret plans/Boat' }).waitFor()
    assert.deepEqual(readdirSync(files()).sort(), ['Boat', 'Home.server', 'garden'])
    assert.equal(readFileSync(files('Boat', 'Sail.note'), 'utf8'), 'Blue')
    await main.getByRole('listitem').filter({ hasText: 'Boat' }).getByRole('link', { name: 'People', exact: true }).click()
    await main.getByLabel('Username to add').fill('demo-bob')
    await button(main, 'Add').click()
    await main.getByLabel('Access for demo-bob').waitFor()
    const boat = await main.getByLabel('Folder ID', { exact: true }).textContent()
    await bob.goto(server.url + '#join=' + boat)
    await bob.getByRole('main').getByRole('link', { name: 'Sail.note' }).click()
    await bob.getByRole('textbox', { name: 'Sail.note' }).fill('Red')
    await bob.getByText('Saved', { exact: true }).waitFor()
    assert.equal(await bob.getByText('Secret plans').count(), 0)
    await until(async () => await onDisk('Work', 'Secret plans', 'Boat', 'Sail.note') === 'Red', 'the copy inside other folders')
    // Folders around it can be renamed, and it follows.
    await page.goto(server.url + '#/')
    await choose(page, 'Work', 'Rename')
    await page.keyboard.type('Office')
    await page.keyboard.press('Enter')
    await tree.getByRole('link', { name: 'Office' }).waitFor()
    await bob.getByRole('textbox', { name: 'Sail.note' }).fill('Green')
    await until(async () => await onDisk('Office', 'Secret plans', 'Boat', 'Sail.note') === 'Green', 'the copy after a move')
    assert.equal(await onDisk('Office', 'Secret plans', 'Boat', 'Sail (changed on this computer).note'), undefined)
    // Deleting a folder around it would delete what others use, so it says no.
    await choose(page, 'Office', 'Delete')
    await page.getByText('inside it is on a server').waitFor()

    // The server is off: the copy opens, and only what is on this computer can change.
    await home.stop()
    await tree.getByRole('link', { name: 'Plants.list' }).click()
    await main.getByText('offline copy, view only').waitFor()
    await page.getByRole('checkbox', { name: 'From Bob' }).waitFor()
    assert.ok(await page.getByRole('checkbox', { name: 'From Bob' }).isDisabled())
    await tree.getByRole('link', { name: 'Talk.chat' }).click()
    await page.getByRole('log').getByText('Hello from here').waitFor()

    if (!development) {
      // Without the internet even the page itself comes from the browser.
      await page.context().setOffline(true)
      await page.reload()
      await tree.getByRole('link', { name: 'Plants.list' }).click()
      await page.getByRole('checkbox', { name: 'From Bob' }).waitFor()
      await tree.getByRole('link', { name: 'Diary.note' }).click()
      await page.getByRole('textbox', { name: 'Diary.note' }).fill('Written without the internet')
      await page.getByText('Saved', { exact: true }).waitFor()
      await page.context().setOffline(false)
    }
    // Back again, it is live, and nothing was lost.
    await server.add('home', port + 50)
    await tree.getByRole('link', { name: 'Plants.list' }).click()
    await button(page, 'Add a task').waitFor({ timeout: 25_000 })
    // Without the server the files are simply yours again.
    await page.goto(server.url + '#/')
    await main.getByRole('link', { name: 'Home.server' }).click()
    await button(main, 'Disconnect this server…').click()
    await button(main, 'Disconnect this server').click()
    await until(async () => await main.getByRole('row', { name: /garden/ }).count() === 1 && !await main.getByRole('link', { name: 'Home.server' }).count(), 'the folder without its server')
    await tree.getByRole('link', { name: 'Plants.list' }).click()
    await button(page, 'Add a task').waitFor()
    assert.match(await onDisk('garden', 'Plants.list'), /From Bob/)
    assert.deepEqual(await onDisk(), ['Diary.note', 'Office', 'garden'])
  },

  /** Signing up and out, and a page that works at 320 pixels with the keyboard. */
  async account({ user, server, visit }) {
    const page = await visit({ viewport: { width: 320, height: 640 } })
    await signUp(page, 'new-person')
    await page.getByRole('main').getByRole('button', { name: /^Keep files here/ }).last().click()
    await page.getByRole('main').getByRole('button', { name: /^Keep files here/ }).waitFor({ state: 'detached' })
    await page.getByRole('main').getByRole('button', { name: /^Task list/ }).last().waitFor()
    await button(page, 'Files').click()
    await page.keyboard.press('Escape')
    await page.getByRole('main').getByRole('button', { name: /^Task list/ }).last().click()
    await page.keyboard.type('Home')
    await page.keyboard.press('Enter')
    await button(page, 'Add a task').waitFor()
    await page.goto(server.url + '#setup')
    await page.getByRole('heading', { name: 'Start your server' }).waitFor()
    for (const hash of ['#/', '#/Home.list', '#/My%20files.server', '#setup', '#account', '#setup=1&address=https://a-rather-long-name.files.example.com']) {
      await page.goto(server.url + hash)
      await page.waitForTimeout(200)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash + ' is wider than the screen')
    }
    await page.goto(server.url + '#account')
    await page.getByLabel('Name').fill('New Person')
    await button(page, 'Save').click()
    await page.getByText('Saved your account.').waitFor()
    await button(page, 'Change password…').click()
    await page.getByLabel('Current password').fill('a long enough password')
    await page.getByLabel('New password').fill('an even longer password')
    await button(page, 'Change password').click()
    await page.getByText('Changed your password.').waitFor()
    await button(page, 'Files').click()
    await page.getByRole('link', { name: 'New Person' }).waitFor()
    await button(page, 'Sign out').click()
    await page.getByLabel('Username').fill('new-person')
    await page.getByLabel('Password').fill('wrong password here')
    await button(page, 'Sign in').click()
    await page.getByRole('alert').getByText('Wrong username or password.').waitFor()
    await page.getByLabel('Password').fill('an even longer password')
    await button(page, 'Sign in').click()
    await page.locator('#content').waitFor()

    const ada = await user('demo-ada', project, { viewport: { width: 320, height: 640 } })
    for (const name of ['', 'People.people', 'Tasks.list', 'Plan.md', 'General.chat']) {
      await ada.goto(server.url + project + name)
      await ada.waitForTimeout(300)
      assert.ok(await ada.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main').scrollWidth <= innerWidth), name + ' is wider than the screen')
    }
    await ada.goto(server.url + '#/')
    await ada.getByRole('main').getByRole('link', { name: /\.server$/ }).first().click()
    await ada.getByLabel('Folder to share').waitFor()
    assert.ok(await ada.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'The server page is wider than the screen')
    await ada.goto(server.url + '#computer')
    await ada.getByRole('heading', { name: 'This computer' }).waitFor()
    assert.ok(await ada.evaluate(() => document.querySelector('main').scrollWidth <= innerWidth), 'The page of this computer is wider than the screen')
  },
}

async function run(name, browser, port) {
  const server = await startServer(port)
  const contexts = []
  const problems = []
  async function visit(options) {
    const context = await browser.newContext({ viewport: { width: 1200, height: 760 }, permissions: ['camera', 'microphone'], ...options })
    context.setDefaultTimeout(12_000)
    contexts.push(context)
    const page = await context.newPage()
    page.on('pageerror', error => problems.push(error.message))
    await page.goto(server.url)
    return page
  }
  async function user(username, hash, options) {
    const page = await visit(options)
    await page.getByRole('button', { name: new RegExp('^' + username) }).click()
    await page.locator('#content').waitFor()
    if (hash) {await page.goto(server.url + hash)}
    return page
  }
  try {
    await journeys[name]({ user, visit, server, port })
    assert.deepEqual(problems, [])
    process.stdout.write('passed  ' + name + '\n')
    return true
  } catch (error) {
    process.stdout.write('FAILED  ' + name + '\n' + error.stack + '\n' + problems.join('\n') + '\n')
    return false
  } finally {
    if (SCREENSHOTS) {
      mkdirSync(SCREENSHOTS, { recursive: true })
      const pages = contexts.flatMap(context => context.pages())
      await Promise.all(pages.map((page, index) => page.screenshot({ path: join(SCREENSHOTS, name + '-' + (index + 1) + '.png') })))
    }
    await Promise.all(contexts.map(context => context.close()))
    await server.stop()
  }
}

const chosen = process.argv.slice(2).filter(name => name !== '--dev')
const names = chosen.length ? chosen : Object.keys(journeys)
const unknown = names.find(name => !Object.hasOwn(journeys, name))
if (unknown) {throw new Error('Unknown journey "' + unknown + '". Choose from: ' + Object.keys(journeys).join(', '))}
process.env.NODE_ENV = development ? 'development' : 'production'
await build({ mode: process.env.NODE_ENV, logLevel: 'warn', build: { outDir: app, emptyOutDir: true, minify: !development } })
const browser = await chromium.launch({
  executablePath: CHROME_PATH, channel: CHROME_PATH ? undefined : 'chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
const results = await Promise.all(names.map((name, index) => run(name, browser, (development ? 4320 : 4300) + index)))
await browser.close()
rmSync(app, { recursive: true })
process.exitCode = results.every(Boolean) ? 0 : 1
