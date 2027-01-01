import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, statSync } from 'node:fs'

/** The server for Windows, as the website offers it. Undefined when it was not built. */
export function openInstaller(file, version) {
  let bytes
  try {bytes = readFileSync(file)} catch {return undefined}
  return {
    version, sum: createHash('sha256').update(bytes).digest('hex'),
    send(req, res) {
      res.writeHead(200, { 'Content-Type': 'application/vnd.microsoft.portable-executable', 'Content-Length': statSync(file).size, 'Cache-Control': 'public, max-age=86400' })
      if (req.method === 'HEAD') {res.end()} else {createReadStream(file).on('error', () => res.destroy()).pipe(res)}
    },
  }
}
