import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const { LOCALAPPDATA = '', APPDATA = '' } = process.env
export const folder = join(LOCALAPPDATA, 'uduzgak-server')
export const program = join(folder, 'uduzgak-server.exe')
/** A newer version, while it replaces this one, and the one it replaced. */
export const newer = join(folder, 'update.exe')
const previous = join(folder, 'previous.exe')
const shortcut = join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'uduzgak server.lnk')
// Only for this person, so Windows asks for no administrator.
const startup = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
const apps = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\uduzgak-server`

function registry(...args) {execFileSync('reg', args, { stdio: 'ignore', windowsHide: true })}

const wait = time => new Promise(resolve => {setTimeout(resolve, time)})

/** Windows lets go of a program a moment after it ends. */
async function replace(from, to) {
  for (let tries = 0; ; tries++) {
    try {
      renameSync(from, to)
      return
    } catch (error) {
      if (tries > 50) {throw error}
      await wait(200)
    }
  }
}

export async function restore() {
  if (existsSync(previous)) {await replace(previous, program)}
}

/** After an update worked. */
export function cleanUp() {
  for (const file of [newer, previous]) {
    try {rmSync(file, { force: true })} catch { /* The next start does it. */ }
  }
}

/** Puts this program where it stays, and has Windows start it. */
export async function install(version) {
  mkdirSync(folder, { recursive: true })
  rmSync(previous, { force: true })
  copyFileSync(process.execPath, program + '.new')
  if (existsSync(program)) {await replace(program, previous)}
  await replace(program + '.new', program)
  registry('add', startup, '/v', 'uduzgak server', '/t', 'REG_SZ', '/d', '"' + program + '" --start', '/f')
  for (const [name, value] of [['DisplayName', 'uduzgak server'], ['DisplayVersion', version], ['Publisher', 'uduzgak'], ['DisplayIcon', program],
    ['UninstallString', '"' + program + '" --remove']]) {registry('add', apps, '/v', name, '/t', 'REG_SZ', '/d', value, '/f')}
  for (const name of ['NoModify', 'NoRepair']) {registry('add', apps, '/v', name, '/t', 'REG_DWORD', '/d', '1', '/f')}
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', '$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LINK);$s.TargetPath=$env:TARGET;$s.Save()'],
      { env: { ...process.env, LINK: shortcut, TARGET: program }, stdio: 'ignore', windowsHide: true })
  } catch { /* It works without one. */ }
}

export function launch(file, ...args) {
  spawn(file, args, { cwd: folder, detached: true, stdio: 'ignore' }).unref()
}

/** Undoes all of it, except for the files of the person. */
export function uninstall() {
  for (const args of [[startup, '/v', 'uduzgak server'], [apps]]) {
    try {registry('delete', ...args, '/f')} catch { /* It is gone already. */ }
  }
  rmSync(shortcut, { force: true })
  // A program cannot delete itself while it runs.
  spawn('cmd', ['/d', '/c', 'ping -n 4 127.0.0.1 >nul & rmdir /s /q "%TARGET%"'],
    { cwd: APPDATA, env: { ...process.env, TARGET: folder }, detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
}

export function openPage(url) {
  spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref()
}
