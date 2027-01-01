/**
 * Makes dist/uduzgak-server.exe, or the file you name: Node.js for Windows with the server inside it.
 * Works on any system, because nothing of it runs here.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NtExecutable, NtExecutableResource, Resource } from 'resedit'
import { build } from 'vite'
import manifest from '../package.json' with { type: 'json' }

const version = process.env.UDUZGAK_VERSION || manifest.version
const here = fileURLToPath(new URL('.', import.meta.url))
const output = resolve(process.argv[2] ?? join(here, '..', 'dist', 'uduzgak-server.exe'))
const work = mkdtempSync(join(tmpdir(), 'uduzgak-installer-'))

/** The same version as the one that runs this, because both have to agree on what is inside. */
async function downloadNode() {
  const base = 'https://nodejs.org/dist/' + process.version + '/'
  const load = async name => {
    const response = await fetch(base + name)
    if (!response.ok) {throw new Error(base + name + ' answered ' + response.status)}
    return Buffer.from(await response.arrayBuffer())
  }
  const [sums, program] = await Promise.all([load('SHASUMS256.txt'), load('win-x64/node.exe')])
  const sum = createHash('sha256').update(program).digest('hex')
  if (!sums.toString().includes(sum + '  win-x64/node.exe')) {throw new Error('The downloaded Node.js is not the expected one')}
  return program
}

/** Node.js runs what is in this resource, if the mark in the program says that there is one. */
function addServer(resources, blob) {
  const data = 10
  resources.replaceResourceEntry({ type: data, id: 'NODE_SEA_BLOB', lang: 1033, codepage: 0, bin: blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength) })
}

function mark(program) {
  const off = Buffer.from('NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:0')
  const at = program.indexOf(off)
  if (at < 0 || program.includes(off, at + 1)) {throw new Error('This Node.js has no place for a program')}
  program.write('1', at + off.length - 1)
  return program
}

/** Our part, name and icon, and no window. The signature goes, because it is for Node.js without them. */
function assemble(program, blob) {
  const executable = NtExecutable.from(program, { ignoreCert: true })
  const windows = 2
  executable.newHeader.optionalHeader.subsystem = windows
  const resources = NtExecutableResource.from(executable)
  const icon = readFileSync(join(here, 'icon.png'))
  for (const group of Resource.IconGroupEntry.fromEntries(resources.entries)) {
    Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, [{
      width: 256, height: 256, bitCount: 32, isIcon: () => false, isRaw: () => true,
      bin: icon.buffer.slice(icon.byteOffset, icon.byteOffset + icon.byteLength),
    }])
  }
  const [info] = Resource.VersionInfo.fromEntries(resources.entries)
  const parts = version.split('.').map(Number)
  info.setFileVersion(...parts, 0)
  info.setProductVersion(...parts, 0)
  const english = { lang: 1033, codepage: 1200 }
  for (const language of info.getAllLanguagesForStringValues()) {info.removeAllStringValues(language)}
  info.setStringValues(english, {
    FileDescription: 'uduzgak server', ProductName: 'uduzgak server', CompanyName: 'uduzgak', OriginalFilename: 'uduzgak-server.exe',
    LegalCopyright: 'Contains Node.js, Copyright Node.js contributors',
  })
  info.outputToResourceEntries(resources.entries)
  addServer(resources, blob)
  resources.outputResource(executable)
  return mark(Buffer.from(executable.generate()))
}

try {
  await build({
    configFile: false, logLevel: 'warn', root: here,
    define: { 'import.meta.env.VITE_VERSION': JSON.stringify(version), 'import.meta.env.VITE_APP': JSON.stringify(process.env.UDUZGAK_APP || 'https://uduzgak.com') },
    ssr: { noExternal: true },
    build: { ssr: 'main.mjs', outDir: work, emptyOutDir: true, rollupOptions: { output: { format: 'cjs', entryFileNames: 'server.cjs' } } },
  })
  const blob = join(work, 'server.blob')
  writeFileSync(join(work, 'sea.json'), JSON.stringify({ main: join(work, 'server.cjs'), output: blob, disableExperimentalSEAWarning: true }))
  execFileSync(process.execPath, ['--experimental-sea-config', join(work, 'sea.json')], { stdio: ['ignore', 'ignore', 'inherit'] })
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, assemble(await downloadNode(), readFileSync(blob)))
  process.stdout.write(output + ' is ready\n')
} finally {rmSync(work, { recursive: true, force: true })}
