import { mkdirSync, openSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { findRunning, openProgram, quitRunning, skipUpdate } from './program.mjs'
import { downloadTunnel, openTunnel } from './tunnel.mjs'
import { takeOver } from './update.mjs'
import { cleanUp, folder, install, launch, newer, openPage, program, restore, uninstall } from './windows.mjs'

/**
 * uduzgak-server.exe. Opened from anywhere, it installs itself and starts the installed one. That one runs without a window.
 * --start comes from Windows after signing in, and --remove from its list of apps. --update comes from the version before.
 */
const version = import.meta.env.VITE_VERSION
const app = process.env.UDUZGAK_APP || import.meta.env.VITE_APP
const base = process.env.UDUZGAK_BASE || join(homedir(), 'uduzgak-server')
const has = flag => process.argv.includes(flag)
const show = url => {if (!process.env.UDUZGAK_QUIET) {openPage(url)}}

function openLog(name) {
  mkdirSync(base, { recursive: true })
  const file = openSync(join(base, name), 'w')
  return text => {writeSync(file, new Date().toISOString() + ' ' + text + '\n')}
}

/** Whether this version comes up where it was installed. */
async function runs() {
  for (let tries = 0; tries < 60; tries++) {
    if ((await findRunning(base))?.version === version) {return true}
    await new Promise(resolve => {setTimeout(resolve, 1000)})
  }
  return false
}

async function main() {
  process.env.UDUZGAK_ICE_SERVERS ||= '[{"urls":"stun:stun.cloudflare.com:3478"}]'
  if (has('--remove')) {
    await quitRunning(base)
    uninstall()
    return
  }
  if (has('--update')) {
    await takeOver({
      stop: () => quitRunning(base), install: () => install(version), restore, skip: () => skipUpdate(base, version), log: openLog('update.txt'),
      launch: () => launch(program, ...has('--start') ? ['--start'] : []), runs,
    })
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
    launch(program)
    return
  }
  const log = openLog('log.txt')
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
    update: { file: newer, install: show => launch(newer, '--update', ...show ? [] : ['--start']) },
    ended: () => setTimeout(() => process.exit(), 500),
  })
  if (!has('--start')) {show(url)}
  // By then an update that brought this version is over.
  setTimeout(cleanUp, 2 * 60_000)
}

// eslint-disable-next-line unicorn/prefer-top-level-await -- the program is a CommonJS file, which cannot wait
void main()
