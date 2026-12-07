import { expect, it } from 'vitest'
import { moveItemAfterPeer, moveItemBeforePeer } from './manual-order'

type Item = { id: string; group: string }
const peers = (a: Item, b: Item) => a.group === b.group

it('moves a dragged item before a later peer without disturbing interleaved groups', () => {
  const items: Array<Item> = [
    { id: 'a', group: 'one' }, { id: 'x', group: 'two' },
    { id: 'b', group: 'one' }, { id: 'c', group: 'one' },
  ]
  const move = moveItemBeforePeer

  expect(move(items, 'a', 'c', peers).map((item) => item.id)).toEqual(['b', 'x', 'a', 'c'])
  expect(items.map((item) => item.id)).toEqual(['a', 'x', 'b', 'c'])
})

it('rejects cross-group targets, missing items and self drops without changing the input', () => {
  const items: Array<Item> = [
    { id: 'a', group: 'one' }, { id: 'x', group: 'two' }, { id: 'b', group: 'one' },
  ]
  const move = moveItemBeforePeer
  for (const [source, target] of [['a', 'x'], ['a', 'missing'], ['missing', 'b'], ['a', 'a']] as const) {
    const result = move(items, source, target, peers)
    expect(result).toEqual(items)
    expect(result).not.toBe(items)
  }
})

it('places an item after a selected peer using stable sibling slots', () => {
  const items: Array<Item> = [
    { id: 'a', group: 'one' }, { id: 'x', group: 'two' },
    { id: 'b', group: 'one' }, { id: 'c', group: 'one' },
  ]
  const move = moveItemAfterPeer

  expect(move(items, 'a', 'b', peers).map((item) => item.id)).toEqual(['b', 'x', 'a', 'c'])
})
