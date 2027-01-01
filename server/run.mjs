import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { openHost } from './host.mjs'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)).toString())

/**
 * The server add-on: keeps files on this computer for one owner, and offers folders to others.
 * Whoever has the key it prints can claim it in the app, and nobody else.
 */
const { UDUZGAK_APP, UDUZGAK_ADDRESS, UDUZGAK_FILES, UDUZGAK_SETTINGS, HOST = '127.0.0.1' } = process.env
const port = Number(process.env.PORT || 4180)

function print(text) {process.stdout.write(text + '\n')}

function originOf(name, value) {
  try {return new URL(value).origin}
  catch {throw new Error('Set ' + name + ' to a full address, like https://example.com')}
}

const base = join(homedir(), 'uduzgak-server')
const settings = join(UDUZGAK_SETTINGS || join(base, 'settings'), 'server.json')
const known = existsSync(settings) ? JSON.parse(readFileSync(settings).toString()) : undefined
const app = originOf('UDUZGAK_APP', UDUZGAK_APP || known?.app || 'https://uduzgak.com')
// Inside Docker it cannot know how others reach it.
const address = UDUZGAK_ADDRESS ? originOf('UDUZGAK_ADDRESS', UDUZGAK_ADDRESS) : HOST === '127.0.0.1' ? 'http://localhost:' + port : ''

async function accountKey() {
  for (;;) {
    try {
      const response = await fetch(app + '/api/key')
      if (response.ok) {return (await response.json()).key}
    } catch { /* Try again below. */ }
    print('Waiting for ' + app + '…')
    await new Promise(resolve => {setTimeout(resolve, 5000)})
  }
}

const host = openHost({
  // Once it has an owner it knows the key, and starts without the account service.
  app, key: known ? undefined : await accountKey(),
  directory: UDUZGAK_FILES || join(base, 'files'),
  settings,
})
const server = createServer((req, res) => {void host.handle(req, res, req.url)})
server.listen(port, HOST, () => {
  print('uduzgak server ' + version + ' runs on ' + (address || 'port ' + port))
  if (host.claimed) {
    print('It belongs to ' + host.claimed.owner + '.')
    return
  }
  const link = app + '/#setup=' + host.code + (address && '&address=' + encodeURIComponent(address))
  print('\nIt needs an owner. Open ' + app + ', choose New and then Server, and paste this key:\n\n  ' + host.code +
    '\n\nOr open this link, which has the key in it:\n\n  ' + link + '\n\nKeep both to yourself until it is connected.\n')
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    host.close()
    server.close()
    server.closeAllConnections()
  })
}
