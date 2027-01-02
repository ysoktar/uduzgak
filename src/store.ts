/** What the browser keeps for this page: the folder someone picked, and their key. */
type Name = 'folders' | 'keys'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, refuse) => {
    const request = indexedDB.open('uduzgak', 2)
    request.addEventListener('upgradeneeded', () => {
      for (const name of ['folders', 'keys']) {
        if (!request.result.objectStoreNames.contains(name)) {request.result.createObjectStore(name)}
      }
    })
    request.addEventListener('success', () => resolve(request.result))
    request.addEventListener('error', () => refuse(request.error ?? new Error('No storage')))
  })
}

export async function store<Result>(name: Name, mode: IDBTransactionMode, use: (items: IDBObjectStore) => IDBRequest<Result>): Promise<Result> {
  const db = await open()
  try {
    return await new Promise((resolve, refuse) => {
      const request = use(db.transaction(name, mode).objectStore(name))
      request.addEventListener('success', () => resolve(request.result))
      request.addEventListener('error', () => refuse(request.error ?? new Error('No storage')))
    })
  } finally {db.close()}
}
