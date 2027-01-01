import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { openHost } from './host.mjs'

const wait = time => new Promise(resolve => {setTimeout(resolve, time)})

async function accountKey(app, waiting) {
  for (;;) {
    try {
      const response = await fetch(app + '/api/key')
      if (response.ok) {return (await response.json()).key}
    } catch { /* Try again below. */ }
    waiting()
    await wait(5000)
  }
}

/** Starts listening. Once a server has an owner it knows the key of the accounts, and starts without them. */
export async function startServer({ app, files, settings, hostname, port, waiting }) {
  const host = openHost({ app, key: existsSync(settings) ? undefined : await accountKey(app, waiting), directory: files, settings })
  const server = createServer((req, res) => {void host.handle(req, res, req.url)})
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, hostname, resolve)
  })
  return {
    host, port: server.address().port,
    close() {
      host.close()
      server.close()
      server.closeAllConnections()
    },
  }
}

/** The link that fills in the key and the address in the app. */
export function setupLink(app, code, address) {
  return app + '/#setup=' + code + (address && '&address=' + encodeURIComponent(address))
}

/** What the settings of a server say, before it runs. */
export function readSettings(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file).toString()) : undefined
}
