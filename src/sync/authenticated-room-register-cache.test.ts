import { expect, it, vi } from 'vitest'
import { createEncryptedInbox } from '../persistence/encrypted-inbox'
import { prepareRoomChange } from '../persistence/room-change-envelope'
import { createRelayInvitation } from '../p2p/relay-crypto'
import { refreshRoomRegisterCache } from './authenticated-room-register-cache'
import type { RegisterChange } from './convergent-registers'

const change: RegisterChange = { id: 'actor:1', actor: 'actor', clock: 1, entity: 'task', field: 'title', value: 'Offline' }
function fixture() {
  const { roomId, secret } = createRelayInvitation()
  const data = new Map<string, unknown>()
  const backend = {
    get: async (key: string) => data.get(key),
    set: async (key: string, value: unknown) => { data.set(key, value) },
    delete: async (key: string) => { data.delete(key) },
    keys: async () => [...data.keys()],
  }
  const inbox = createEncryptedInbox(backend)
  const packet = (value: unknown = change, room = roomId, key = secret) =>
    prepareRoomChange(room, key, new TextEncoder().encode(JSON.stringify(value)))
  const transfer = async () => undefined
  const refresh = (key = secret, room = roomId) => refreshRoomRegisterCache(inbox, backend, room, key, transfer)
  const cacheKey = (id: string) => `register-packet:${roomId}:${id}`
  const legacyKey = `register-change:${roomId}:${change.id}`
  return { roomId, secret, data, backend, inbox, packet, refresh, cacheKey, legacyKey, transfer }
}

it('persists only authenticated ciphertext, replays idempotently and isolates Rooms', async () => {
  const f = fixture()
  const packet = await f.packet()
  await f.inbox.receive(f.roomId, [packet])
  expect(await f.refresh()).toMatchObject({ applied: 1, pending: 0, snapshot: { task: { title: 'Offline' } } })
  expect([...f.data]).toEqual([[f.cacheKey(packet.id), [...packet.ciphertext]]])
  await f.inbox.receive(f.roomId, [packet, await f.packet()])
  expect(await f.refresh()).toMatchObject({ applied: 0, pending: 0, snapshot: { task: { title: 'Offline' } } })
  expect((await f.refresh(f.secret, createRelayInvitation().roomId)).snapshot).toEqual({})
  await expect(f.refresh(createRelayInvitation().secret)).rejects.toThrow('Invalid sealed relay change')
})

it('rejects corrupt or relocated cached packets even with no pending packets', async () => {
  const f = fixture()
  const packet = await f.packet()
  await f.inbox.receive(f.roomId, [packet])
  await f.refresh()
  const tampered = [...packet.ciphertext]
  tampered[tampered.length - 1] ^= 1
  f.data.set(f.cacheKey(packet.id), tampered)
  await expect(f.refresh()).rejects.toThrow('Invalid sealed relay change')
  f.data.delete(f.cacheKey(packet.id))
  f.data.set(f.cacheKey('f'.repeat(32)), [...packet.ciphertext])
  await expect(f.refresh()).rejects.toThrow('Encrypted change ID mismatch')
  f.data.clear()
  const other = createRelayInvitation().roomId
  f.data.set(`register-packet:${other}:${packet.id}`, [...packet.ciphertext])
  await expect(f.refresh(f.secret, other)).rejects.toThrow('Encrypted change room mismatch')
})

it.each([
  ['invalid payload', async (f: ReturnType<typeof fixture>) => f.packet({ ...change, clock: -1 }), 'Invalid register payload'],
  ['logical conflict', async (f: ReturnType<typeof fixture>) => f.packet({ ...change, value: 'Conflict' }), 'Conflicting change identity'],
  ['different key', async (f: ReturnType<typeof fixture>) => f.packet(change, f.roomId, createRelayInvitation().secret), 'Invalid sealed relay change'],
] as const)('rejects a batch containing %s without acknowledging any packet', async (_name, invalid, reason) => {
  const f = fixture()
  await f.inbox.receive(f.roomId, [await f.packet(), await invalid(f)])
  await expect(f.refresh()).rejects.toThrow(reason)
  expect(await f.inbox.pending(f.roomId)).toHaveLength(2)
  expect([...f.data.keys()].every(key => key.startsWith('encrypted-inbox:'))).toBe(true)
})

it('rejects changed bytes under an already cached packet identity', async () => {
  const f = fixture()
  const packet = await f.packet()
  await f.inbox.receive(f.roomId, [packet])
  await f.refresh()
  const ciphertext = Uint8Array.from(packet.ciphertext)
  ciphertext[ciphertext.length - 1] ^= 1
  await f.inbox.receive(f.roomId, [{ id: packet.id, ciphertext }])
  await expect(f.refresh()).rejects.toThrow('Change ID conflict')
  expect(await f.inbox.pending(f.roomId)).toHaveLength(1)
  expect(f.data.get(f.cacheKey(packet.id))).toEqual([...packet.ciphertext])
})

it('retains unproven legacy records and migrates only after equivalent ciphertext is durable', async () => {
  const f = fixture()
  f.data.set(f.legacyKey, change)
  await expect(f.refresh()).rejects.toThrow('Legacy register record requires authenticated replay')
  const packet = await f.packet()
  await f.inbox.receive(f.roomId, [packet])
  const failing = { ...f.backend, set: vi.fn(async () => {throw new Error('quota exceeded')}) }
  await expect(refreshRoomRegisterCache(f.inbox, failing, f.roomId, f.secret, f.transfer)).rejects.toThrow('quota exceeded')
  expect(f.data.get(f.legacyKey)).toEqual(change)
  expect(await f.inbox.pending(f.roomId)).toHaveLength(1)
  expect((await f.refresh()).snapshot).toEqual({ task: { title: 'Offline' } })
  expect([...f.data]).toEqual([[f.cacheKey(packet.id), [...packet.ciphertext]]])
})

it('does not delete a conflicting legacy record or acknowledge its replay', async () => {
  const f = fixture()
  f.data.set(f.legacyKey, { ...change, value: 'Legacy conflict' })
  await f.inbox.receive(f.roomId, [await f.packet()])
  await expect(f.refresh()).rejects.toThrow('Conflicting change identity')
  expect(f.data.has(f.legacyKey)).toBe(true)
  expect(await f.inbox.pending(f.roomId)).toHaveLength(1)
})

it('an empty Room does not bind a key until an authenticated packet exists', async () => {
  const f = fixture()
  expect((await f.refresh(createRelayInvitation().secret)).snapshot).toEqual({})
  await f.inbox.receive(f.roomId, [await f.packet()])
  expect((await f.refresh()).snapshot).toEqual({ task: { title: 'Offline' } })
  await expect(f.refresh(createRelayInvitation().secret)).rejects.toThrow('Invalid sealed relay change')
})
