import { expect, it } from 'vitest'
import { applyEdit, clash, diff, invert, rebase } from './text-merge'

/** What someone sees when another person's text arrives while they type. */
function merge(base: string, mine: string, theirs: string) {
  return applyEdit(mine, rebase(diff(base, theirs), diff(base, mine), false))
}

let seed = 7
const random = (below: number) => {
  seed = (seed * 48_271) % 2_147_483_647
  return seed % below
}
const pieces = ['a', 'b', ' ', '\n', 'word', 'two words', '😀', 'ağaç', '- [ ] ', 'aa']
function change(text: string) {
  let result = text
  for (let count = random(4); count >= 0; count--) {
    const at = random(result.length + 1)
    result = result.slice(0, at) + (random(3) ? pieces[random(pieces.length)] : '') + result.slice(at + (random(2) ? random(6) : 0))
  }
  return result
}

const words = (start: number) => Array.from({ length: 3000 }, (_, index) => 'w' + (start + index)).join(' ')

it('keeps what two people type in one text', () => {
  expect(merge('One two three', 'One, two three', 'One two three four')).toBe('One, two three four')
  expect(merge('The red car', 'The red car is fast', 'The blue car')).toBe('The blue car is fast')
  expect(merge('Hello', 'Hello Ada', 'Hello Bob')).toBe('Hello Ada Bob')
  expect(merge('a\nb\nc\n', 'a\nc\n', 'a\nb\nc\nd\n')).toBe('a\nc\nd\n')
  expect(merge('there', 'the there', 'now there')).toBe('the now there')
  // Someone removes a paragraph in which the other one just added a word.
  expect(merge('Keep. Old text here. End.', 'Keep. End.', 'Keep. Old text NEW here. End.')).toBe('Keep. NEW End.')
})

it('finds separate changes, so a cursor between them stays', () => {
  const base = 'First line\n\nMiddle line\n\nLast line'
  expect(diff(base, '# First line\n\nMiddle line\n\nLast line!')).toEqual([{ at: 0, remove: 0, insert: '# ' }, { at: base.length, remove: 0, insert: '!' }])
  expect(diff('red car', 'blue bike')).toHaveLength(1)
  expect(diff('😀', '😁')).toEqual([{ at: 0, remove: 2, insert: '😁' }])
})

it('ends with the same text whoever was first, for any changes', () => {
  for (let round = 0; round < 3000; round++) {
    const base = change(change('Some words to start with. '))
    const [one, two] = [change(base), change(base)]
    const [a, b] = [diff(base, one), diff(base, two)]
    expect(applyEdit(base, a)).toBe(one)
    expect(applyEdit(one, invert(a, base))).toBe(base)
    expect(applyEdit(one, rebase(b, a, false))).toBe(applyEdit(two, rebase(a, b, true)))
  }
})

it('treats two texts with little in common as one change', () => {
  const [a, b] = [words(0), words(10_000)]
  expect(applyEdit(a, diff(a, b))).toBe(b)
})

it('knows when both changed the same place', () => {
  const base = 'One two three'
  expect(clash(diff(base, 'One 2 three'), diff(base, 'One zwei three'))).toBe(true)
  expect(clash(diff(base, '1 two three'), diff(base, 'One two 3'))).toBe(false)
})
