import { expect, it } from 'vitest'
import { newId, readId, readInvite, writeInvite } from './ids.mjs'

it('reads an ID however someone types it', () => {
  const id = newId()
  for (const text of [id, ' ' + id.toLowerCase() + ' ', id.replace('-', '')]) {expect(readId(text)).toBe(id)}
  expect(readId('ro1i-k2m9')).toBe('R011-K2M9')
  for (const text of ['', 'R4T8', 'R4T8-K2MU', '../../etc', undefined]) {expect(readId(text)).toBeUndefined()}
})

it('reads a link, and an ID alone', () => {
  const link = { id: newId(), from: 'AAAAA-BBBBB', once: 'CCCCC-DDDDD' }
  expect(readInvite('https://app.example/' + writeInvite(link))).toEqual(link)
  expect(readInvite(writeInvite({ id: link.id, from: link.from }))).toEqual({ id: link.id, from: link.from })
  expect(readInvite(link.id.toLowerCase())).toEqual({ id: link.id })
  expect(readInvite('https://app.example/').id).toBeUndefined()
})
