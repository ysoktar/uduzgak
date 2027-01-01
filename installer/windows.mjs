import { execFileSync, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const { LOCALAPPDATA = '', APPDATA = '' } = process.env
export const folder = join(LOCALAPPDATA, 'uduzgak-server')
export const program = join(folder, 'uduzgak-server.exe')
const shortcut = join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'uduzgak server.lnk')
// Only for this person, so Windows asks for no administrator.
const startup = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
const apps = String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\uduzgak-server`

function registry(...args) {execFileSync('reg', args, { stdio: 'ignore', windowsHide: true })}

const wait = time => new Promise(resolve => {setTimeout(resolve, time)})

/** Puts this program where it stays, and has Windows start it. */
export async function install(version) {
  mkdirSync(folder, { recursive: true })
  copyFileSync(process.execPath, program + '.new')
  for (let tries = 0; ; tries++) {
    try {
      renameSync(program + '.new', program)
      break
    } catch (error) {
      // Windows lets go of a program a moment after it ends.
      if (tries > 50) {throw error}
      await wait(200)
    }
  }
  registry('add', startup, '/v', 'uduzgak server', '/t', 'REG_SZ', '/d', '"' + program + '" --start', '/f')
  for (const [name, value] of [['DisplayName', 'uduzgak server'], ['DisplayVersion', version], ['Publisher', 'uduzgak'], ['DisplayIcon', program],
    ['UninstallString', '"' + program + '" --remove']]) {registry('add', apps, '/v', name, '/t', 'REG_SZ', '/d', value, '/f')}
  for (const name of ['NoModify', 'NoRepair']) {registry('add', apps, '/v', name, '/t', 'REG_DWORD', '/d', '1', '/f')}
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', '$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LINK);$s.TargetPath=$env:TARGET;$s.Save()'],
      { env: { ...process.env, LINK: shortcut, TARGET: program }, stdio: 'ignore', windowsHide: true })
  } catch { /* It works without one. */ }
}

export function launch(...args) {
  spawn(program, args, { cwd: folder, detached: true, stdio: 'ignore' }).unref()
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
