import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { openHost } from './host.mjs'

const wait = time => new Promise(resolve => {setTimeout(resolve, time)})

/** With it the program for Windows checks new versions of itself. Nothing else depends on it. */
async function websiteKey(app, waiting) {
  for (;;) {
    try {
      const response = await fetch(app + '/api/key')
      if (response.ok) {return (await response.json()).key}
    } catch { /* Try again below. */ }
    waiting()
    await wait(5000)
  }
}

/** Starts listening. Once a server has an owner, it starts without the website. */
export async function startServer({ app, files, settings, hostname, port, waiting }) {
  const host = openHost({ app, updateKey: readSettings(settings)?.deed ? undefined : await websiteKey(app, waiting), directory: files, settings })
  let lastUsed = 0
  const server = createServer((req, res) => {
    // Anyone may ask whether it is there, and it asks itself.
    if (req.url !== '/api/hello') {lastUsed = Date.now()}
    void host.handle(req, res, req.url)
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, hostname, resolve)
  })
  return {
    host, port: server.address().port,
    /** When someone last needed it, or 0. */
    get lastUsed() {return lastUsed},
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
