import { expect, it } from 'vitest'
import { IndexedDbReplicaStore } from './indexeddb-replica'

interface FakeRequest<T> {
  result: T
  error: Error | null
  onsuccess: (() => void) | null
  onerror: (() => void) | null
}

interface FakeTransaction {
  oncomplete: (() => void) | null
  onerror: (() => void) | null
  onabort: (() => void) | null
  objectStore: () => {
    get: (key: string) => FakeRequest<string | undefined>
    put: (value: string, key: string) => { error: null }
  }
}

interface FakeOpenRequest extends FakeRequest<unknown> {
  onupgradeneeded: (() => void) | null
}

interface FailedOpenRequest {
  error: Error
  onerror: (() => void) | null
}

function fakeIndexedDb() {
  const records = new Map<string, string>()
  const factory = {
    open() {
      const request: FakeOpenRequest = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }
      const db = {
        objectStoreNames: { contains: () => false },
        createObjectStore: () => undefined,
        close: () => undefined,
        transaction() {
          const tx: FakeTransaction = {
            oncomplete: null, onerror: null, onabort: null,
            objectStore: () => ({
              get: key => {
                const req: FakeRequest<string | undefined> =
                  { result: undefined, error: null, onsuccess: null, onerror: null }
                queueMicrotask(() => {
                  req.result = records.get(key)
                  req.onsuccess?.()
                  queueMicrotask(() => tx.oncomplete?.())
                })
                return req
              },
              put: (value, key) => {
                queueMicrotask(() => { records.set(key, value); tx.oncomplete?.() })
                return { error: null }
              },
            }),
          }
          return tx
        },
      }
      queueMicrotask(() => {
        request.result = db
        request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    },
  }
  return factory
}

it('reads missing documents and replaces a replica without affecting other keys', async () => {
  // @ts-expect-error Partial IndexedDB fake exercises the adapter protocol.
  const store = new IndexedDbReplicaStore(fakeIndexedDb())
  expect(await store.read('unknown')).toBeNull()
  await store.write('workspace', '{"version":1}')
  expect(await store.read('workspace')).toBe('{"version":1}')
  await store.write('workspace', 'second')
  expect(await store.read('workspace')).toBe('second')
  expect(await store.read('unknown')).toBeNull()
})

it('unavailable IndexedDB rejects without a fake successful read', async () => {
  const factory = { open: () => {
    const req: FailedOpenRequest =
      { error: new Error('IndexedDB unavailable'), onerror: null }
    queueMicrotask(() => req.onerror?.())
    return req
  } }
  // @ts-expect-error Partial failed-open fake exercises the error path.
  await expect(new IndexedDbReplicaStore(factory).read('workspace')).rejects.toThrow('IndexedDB unavailable')
})

it('blank replica keys are rejected before touching the database', async () => {
  // @ts-expect-error Partial IndexedDB fake exercises the adapter protocol.
  const store = new IndexedDbReplicaStore(fakeIndexedDb())
  await expect(store.write(' ', 'data')).rejects.toThrow('Replica key is required')
})
