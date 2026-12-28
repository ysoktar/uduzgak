export interface LocalFile {
  id: string
  name: string
  size: number
  type: string
  added: number
}

function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('uduzgak-files', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('catalog', { keyPath: 'id' })
      request.result.createObjectStore('content')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, start: (tx: IDBTransaction) => IDBRequest<T>): Promise<T> {
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['catalog', 'content'], mode)
      tx.onabort = () => reject(tx.error)
      try {
        const request = start(tx)
        tx.oncomplete = () => resolve(request.result)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {db.close()}
}

export async function addFile(file: File) {
  const id = crypto.randomUUID()
  const entry: LocalFile = { id, name: file.name, size: file.size, type: file.type, added: Date.now() }
  await transact('readwrite', tx => {
    tx.objectStore('catalog').add(entry)
    return tx.objectStore('content').add(file, id)
  })
  return id
}

export function removeFile(id: string) {
  return transact('readwrite', tx => {
    tx.objectStore('catalog').delete(id)
    return tx.objectStore('content').delete(id)
  })
}

function isEntry(value: unknown): value is LocalFile {
  return !!value && typeof value === 'object' &&
    'id' in value && typeof value.id === 'string' &&
    'name' in value && typeof value.name === 'string' &&
    'type' in value && typeof value.type === 'string' &&
    'added' in value && typeof value.added === 'number' &&
    'size' in value && typeof value.size === 'number'
}

function isFile(value: unknown): value is File {
  return !!value && typeof value === 'object' && Object.prototype.isPrototypeOf.call(File.prototype, value)
}

export async function listFiles() {
  const entries: Array<unknown> = await transact('readonly', tx => tx.objectStore('catalog').getAll())
  return entries.filter(isEntry).sort((a, b) => b.added - a.added)
}

export async function readFile(id: string) {
  const file: unknown = await transact('readonly', tx => tx.objectStore('content').get(id))
  if (!isFile(file)) {throw new Error('This file is unavailable on this device.')}
  return file
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

export function fileSize(bytes: number) {
  if (bytes < 1024) {return bytes + ' B'}
  return bytes < 1_048_576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1_048_576).toFixed(1) + ' MB'
}
