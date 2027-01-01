import { mkdirSync, openSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { findRunning, openProgram, quitRunning } from './program.mjs'
import { downloadTunnel, openTunnel } from './tunnel.mjs'
import { folder, install, launch, openPage, program, uninstall } from './windows.mjs'

/**
 * uduzgak-server.exe. Opened from anywhere, it installs itself and starts the installed one. That one runs without a window.
 * --start comes from Windows after signing in, and --remove from its list of apps.
 */
const version = import.meta.env.VITE_VERSION
const app = process.env.UDUZGAK_APP || import.meta.env.VITE_APP
const base = process.env.UDUZGAK_BASE || join(homedir(), 'uduzgak-server')
const has = flag => process.argv.includes(flag)
const show = url => {if (!process.env.UDUZGAK_QUIET) {openPage(url)}}

function openLog() {
  mkdirSync(base, { recursive: true })
  const file = openSync(join(base, 'log.txt'), 'w')
  return text => {writeSync(file, new Date().toISOString() + ' ' + text + '\n')}
}

async function main() {
  process.env.UDUZGAK_ICE_SERVERS ||= '[{"urls":"stun:stun.cloudflare.com:3478"}]'
  if (has('--remove')) {
    await quitRunning(base)
    uninstall()
    return
  }
  const running = await findRunning(base)
  if (running?.version === version) {
    if (!has('--start')) {show(running.url)}
    return
  }
  if (process.execPath.toLowerCase() !== program.toLowerCase()) {
    await quitRunning(base)
    await install(version)
    launch()
    return
  }
  const log = openLog()
  // There is no window to write to.
  Object.defineProperty(process, 'stderr', { value: { write: text => log(String(text).trimEnd()) } })
  process.on('uncaughtException', error => {
    log(error.stack)
    process.exit(1)
  })
  const cloudflared = join(folder, 'cloudflared.exe')
  const { url } = await openProgram({
    base, app, version, log, remove: uninstall,
    prepare: () => downloadTunnel(cloudflared),
    tunnel: options => openTunnel({ ...options, log, program: cloudflared, config: join(folder, 'cloudflared.yml') }),
    ended: () => setTimeout(() => process.exit(), 500),
  })
  if (!has('--start')) {show(url)}
}

// eslint-disable-next-line unicorn/prefer-top-level-await -- the program is a CommonJS file, which cannot wait
void main()
