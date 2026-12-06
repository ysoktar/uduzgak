import type { ChangeOutboxBackend } from '../persistence/durable-change-outbox'
import type { createEncryptedInbox } from '../persistence/encrypted-inbox'
import { openRoomChange } from '../persistence/room-change-envelope'
import { mergeRegisterChanges, materializeRegisters, parseRegisterChange } from './convergent-registers'

import type { RegisterChange } from './convergent-registers'

type Inbox = ReturnType<typeof createEncryptedInbox>
type Packet = { id: string; ciphertext: Uint8Array }
const decoder = new TextDecoder('utf-8', { fatal: true })

async function decode(room: string, secret: string, packet: Packet): Promise<RegisterChange> {
  const bytes = await openRoomChange(room, packet.id, secret, packet.ciphertext)
  try {
    return parseRegisterChange(JSON.parse(decoder.decode(bytes)))
  } catch {
    throw new Error('Invalid register payload')
  }
}

function storedPacket(id: string, value: unknown): Packet {
  if (!Array.isArray(value) || value.length < 29 || value.length > 65_536 ||
      value[0] !== 1 || !value.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
    throw new Error('Invalid cached register packet')
  }
  return { id, ciphertext: Uint8Array.from(value) }
}

function samePacket(a: Packet, b: Packet): boolean {
  return a.ciphertext.length === b.ciphertext.length &&
    a.ciphertext.every((byte, index) => byte === b.ciphertext[index])
}

/** Authenticate the entire Room before returning a projection. Only ciphertext is written. */
export async function refreshRoomRegisterCache<T>(
  inbox: Inbox, backend: ChangeOutboxBackend, room: string, secret: string,
  transfer: () => Promise<T>,
) {
  if (!/^[a-f0-9]{64}$/.test(room)) {throw new Error('Invalid change identity')}
  if (!/^[a-f0-9]{64}$/.test(secret)) {throw new Error('Invalid relay secret')}
  const prefix = `register-packet:${room}:`
  const legacyPrefix = `register-change:${room}:`

  async function refresh() {
    const keys = await backend.keys()
    const cached = new Map<string, Packet>()
    const cachedChanges: Array<RegisterChange> = []
    for (const key of keys.filter(key => key.startsWith(prefix))) {
      const packet = storedPacket(key.slice(prefix.length), await backend.get(key))
      cachedChanges.push(await decode(room, secret, packet))
      cached.set(packet.id, packet)
    }
    const previous = mergeRegisterChanges(cachedChanges, [])
    // A known Room must authenticate before starting another transfer.
    const transferred = await transfer()
    const pending = await inbox.pending(room)
    const incoming: Array<RegisterChange> = []
    for (const packet of pending) {
      const saved = cached.get(packet.id)
      if (saved && !samePacket(saved, packet)) {throw new Error('Change ID conflict')}
      if (!saved) {incoming.push(await decode(room, secret, packet))}
    }
    const changes = mergeRegisterChanges(previous, incoming)
    const authenticated = new Map(changes.map(change => [change.id, change]))

    // Legacy records are never a trusted source of register values. Only an
    // authenticated equivalent allows their removal, after ciphertext is saved.
    const legacyKeys = keys.filter(key => key.startsWith(legacyPrefix))
    for (const key of legacyKeys) {
      const legacy = parseRegisterChange(await backend.get(key))
      const proof = authenticated.get(legacy.id)
      if (!proof || key.slice(legacyPrefix.length) !== legacy.id) {
        throw new Error('Legacy register record requires authenticated replay')
      }
      mergeRegisterChanges([proof], [legacy])
    }

    // No acknowledgement or migration occurs before whole-batch validation.
    for (const packet of pending) {
      if (!cached.has(packet.id)) {
        await backend.set(prefix + packet.id, Array.from(packet.ciphertext))
      }
    }
    for (const key of legacyKeys) {await backend.delete(key)}
    for (const packet of pending) {await inbox.acknowledge(room, packet.id)}

    return {
      transferred,
      applied: changes.length - previous.length,
      pending: (await inbox.pending(room)).length,
      snapshot: materializeRegisters(changes),
    }
  }

  return backend.withRoomLock ? backend.withRoomLock(room, refresh) : refresh()
}
