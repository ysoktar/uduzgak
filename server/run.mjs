import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { kindOf, splitName } from '../shared/file-kinds.mjs'
import { readId } from '../shared/ids.mjs'
import { openHost } from './host.mjs'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)).toString())

/**
 * The server add-on: keeps files on this computer for one owner, and offers folders to others.
 * It learns who that is from the .server file made in the app, or from the link it prints.
 */
const { UDUZGAK_APP, UDUZGAK_ADDRESS, UDUZGAK_FILES, UDUZGAK_SETTINGS, UDUZGAK_SETUP, HOST = '127.0.0.1' } = process.env
const port = Number(process.env.PORT || 4180)

function print(text) {process.stdout.write(text + '\n')}

function originOf(name, value) {
  try {return new URL(value).origin}
  catch {throw new Error('Set ' + name + ' to a full address, like https://example.com')}
}

/** Takes the file itself, or a folder it was put in. */
function findServerFile(path) {
  if (!path || !existsSync(path)) {
    if (path && path === process.argv[2]) {throw new Error('There is no file ' + path)}
    return undefined
  }
  if (!statSync(path).isDirectory()) {return path}
  const found = readdirSync(path).filter(name => kindOf(name) === 'server')
  if (found.length > 1) {throw new Error('Keep only one .server file in ' + path + ': ' + found.join(', '))}
  return found.length ? join(path, found[0]) : undefined
}

function readServerFile(path) {
  if (!path) {return undefined}
  let data
  try {data = JSON.parse(readFileSync(path).toString())} catch { /* The check below says what to do. */ }
  if (readId(data?.id) !== data?.id || !data?.id || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(data.owner) || !data.website || !data.address) {
    throw new Error(path + ' is not complete. Open it in the app and download it again.')
  }
  return { ...data, name: splitName(basename(path)).stem }
}

const base = join(homedir(), 'uduzgak-server')
const settings = join(UDUZGAK_SETTINGS || join(base, 'settings'), 'server.json')
const known = existsSync(settings) ? JSON.parse(readFileSync(settings).toString()) : undefined
const file = readServerFile(findServerFile(process.argv[2] ?? UDUZGAK_SETUP))
const website = UDUZGAK_APP || file?.website || known?.app
if (!website) {throw new Error('This server does not know whose it is. Give it the .server file you made in the app, or set UDUZGAK_APP to the address of the app.')}
const app = originOf('UDUZGAK_APP', website)
const address = originOf('UDUZGAK_ADDRESS', UDUZGAK_ADDRESS || file?.address || 'http://localhost:' + port)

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
if (file && !known) {host.claim({ server: file.id, user: file.owner, name: file.name })}
if (file && known && known.id !== file.id) {
  print('Ignored ' + file.name + '.server: this server was set up already, as ' + known.id + '. Its settings have to be removed first.')
}
const server = createServer((req, res) => {void host.handle(req, res, req.url)})
server.listen(port, HOST, () => {
  print('uduzgak server ' + version + ' runs on ' + address)
  if (host.claimed) {print('It belongs to ' + host.claimed.owner + '.')}
  else {print('Open this link to connect it to your account:\n\n  ' + app + '/#setup=' + host.code + '&address=' + encodeURIComponent(address) + '\n')}
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    host.close()
    server.close()
    server.closeAllConnections()
  })
}
