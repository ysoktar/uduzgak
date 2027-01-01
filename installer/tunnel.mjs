import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { Resolver, resolve4, resolveNs } from 'node:dns/promises'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

/** Cloudflare's program, which gives a computer behind a router an address. The sum is from its release notes. */
const release = {
  url: 'https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe',
  sum: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264',
}

const wait = time => new Promise(resolve => {setTimeout(resolve, time)})
const sumOf = bytes => createHash('sha256').update(bytes).digest('hex')

export async function downloadTunnel(path) {
  if (existsSync(path) && sumOf(readFileSync(path)) === release.sum) {return}
  const response = await fetch(release.url)
  if (!response.ok) {throw new Error('The download of cloudflared failed with ' + response.status)}
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sumOf(bytes) !== release.sum) {throw new Error('The downloaded cloudflared is not the expected one')}
  writeFileSync(path + '.new', bytes, { mode: 0o700 })
  renameSync(path + '.new', path)
}

/**
 * Whether Cloudflare has told its own name servers about a new address. Asking any other way too early
 * makes this computer and the router remember for minutes that there is no such address.
 */
async function isPublished(address) {
  try {
    const [server] = await resolveNs('trycloudflare.com')
    const resolver = new Resolver({ timeout: 3000, tries: 1 })
    resolver.setServers(await resolve4(server))
    return (await resolver.resolve4(new URL(address).hostname)).length > 0
  } catch {return false}
}

async function answers(address) {
  try {return (await fetch(address + '/api/hello', { signal: AbortSignal.timeout(10_000) })).ok}
  catch {return false}
}

/**
 * Keeps a tunnel open until it is stopped. Without an address of its own, it gets a new one from Cloudflare each time.
 * "opened" hears each address once it works, and "closed" that there is none.
 */
export function openTunnel({ program, config, port, own, opened, closed, log }) {
  let stopped = false
  let child

  function start() {
    // A file from another tunnel of this person must not get in the way.
    writeFileSync(config, 'no-autoupdate: true\n')
    const args = ['tunnel', '--config', config, '--no-autoupdate', ...own ? ['run'] : ['--url', 'http://127.0.0.1:' + port]]
    const { TUNNEL_TOKEN: _, ...env } = process.env
    child = spawn(program, args, { env: own ? { ...env, TUNNEL_TOKEN: own.token } : env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let text = ''
    const ended = new Promise(resolve => {
      child.once('error', error => {
        log(error.message)
        resolve()
      })
      child.once('exit', resolve)
    })
    const connected = new Promise(resolve => {
      child.stderr.setEncoding('utf8').on('data', chunk => {
        log(chunk.trimEnd())
        text = (text + chunk).slice(-20_000)
        const address = own?.address ?? /https:\/\/[a-z\d]+(?:-[a-z\d]+)+\.trycloudflare\.com/.exec(text)?.[0]
        if (address && text.includes('Registered tunnel connection')) {resolve(address)}
      })
    })
    return { ended: ended.then(() => undefined), connected }
  }

  /** Until it stops answering. A computer that slept can come back with a tunnel that Cloudflare has forgotten. */
  async function watch(address, ended) {
    let over = false
    void ended.then(() => {over = true})
    for (let missed = 0; missed < 3 && !over && !stopped;) {
      await Promise.race([ended, wait(30_000)])
      missed = await answers(address) ? 0 : missed + 1
    }
  }

  async function run() {
    for (let pause = 2000; !stopped; pause = Math.min(pause * 2, 60_000)) {
      const { ended, connected } = start()
      const address = await Promise.race([connected, ended, wait(60_000)])
      if (address && !stopped) {
        // Some networks do not let anyone ask the name servers, so this goes on after a while.
        for (let tries = 0; !own && tries < 15 && !stopped && !await isPublished(address); tries++) {await wait(2000)}
        let works = false
        for (let tries = 0; tries < 10 && !stopped && !works; tries++) {
          works = await answers(address)
          if (!works) {await wait(3000)}
        }
        if (!works) {log(address + ' does not answer')}
        if (works && !stopped) {
          opened(address)
          await watch(address, ended)
          pause = 2000
        }
      }
      child.kill()
      if (!stopped) {
        closed()
        await wait(pause)
      }
    }
  }
  run().catch((/** @type {unknown} */ error) => log(error instanceof Error ? error.stack : String(error)))
  return () => {
    stopped = true
    child?.kill()
  }
}
