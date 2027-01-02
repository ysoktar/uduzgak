import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readSettings, setupLink, startServer } from './start.mjs'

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
const app = originOf('UDUZGAK_APP', UDUZGAK_APP || readSettings(settings)?.app || 'https://uduzgak.com')
// Inside Docker it cannot know how others reach it.
const address = UDUZGAK_ADDRESS ? originOf('UDUZGAK_ADDRESS', UDUZGAK_ADDRESS) : HOST === '127.0.0.1' ? 'http://localhost:' + port : ''

const server = await startServer({
  app, files: UDUZGAK_FILES || join(base, 'files'), settings, hostname: HOST, port,
  waiting: () => print('Waiting for ' + app + '…'),
})
print('uduzgak server ' + version + ' runs on ' + (address || 'port ' + port))
const { host } = server
const link = '  ' + host.code + '\n\nOr open this link, which has the key in it:\n\n  ' + setupLink(app, host.code, address || host.claimed?.address) + '\n'
if (host.claimed) {
  print('It belongs to ' + host.claimed.owner + '.\n\nOnly if ' + host.claimed.owner + ' forgot the password and has a new account key, connect it again with this key:\n\n' + link)
} else {
  print('\nIt needs an owner. Open ' + app + ', choose New and then Server, and paste this key:\n\n' + link + '\nKeep both to yourself until it is connected.\n')
}
for (const signal of ['SIGINT', 'SIGTERM']) {process.once(signal, () => server.close())}
