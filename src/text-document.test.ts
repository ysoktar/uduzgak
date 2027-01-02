import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const server = vi.hoisted(() => ({ content: '', version: 0, off: false, slowest: 0 }))
const unreachable = vi.hoisted(() => new Error('Cannot reach the server.'))

const travel = vi.hoisted(() => () => new Promise(resolve => {setTimeout(resolve, Math.random() * server.slowest)}))

const read = vi.hoisted(() => async () => {
  await travel()
  if (server.off) {throw unreachable}
  const answer = { content: server.content, revision: String(server.version) }
  await travel()
  return answer
})

vi.mock('./api', () => {
  return {
    ApiError: Error, read, readText: read, isUnreachable: (error: unknown) => error === unreachable,
    async change(_: string, __: string, { content, revision }: { content: string; revision: string }) {
      await travel()
      if (server.off) {throw unreachable}
      const first = revision === String(server.version)
      if (first) {
        server.content = content
        server.version++
      }
      const answer = { revision: String(server.version), ...!first && { content: server.content } }
      await travel()
      return answer
    },
  }
})

const { openTextDocument } = await import('./text-document')

beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(server, { content: 'Start.\n', version: 1, off: false, slowest: 0 })
})
afterEach(() => {vi.useRealTimers()})

async function open() {
  const document = openTextDocument('home/Plan.md')
  void document.load()
  await vi.advanceTimersByTimeAsync(1000)
  return document
}
const textOf = (document: Awaited<ReturnType<typeof open>>) => document.state().text ?? ''

it('keeps every word of four people who type at once over a slow connection', async () => {
  const people = await Promise.all([open(), open(), open(), open()])
  server.slowest = 400
  const words: Array<string> = []
  for (let round = 0; round < 300; round++) {
    const index = round % people.length
    const document = people[index]
    const text = textOf(document)
    const breaks = [...text.matchAll(/ |\n/g)].map(match => match.index)
    const at = breaks[Math.floor(Math.random() * breaks.length)]
    const word = 'p' + index + 'r' + round
    words.push(word)
    document.type(text.slice(0, at) + ' ' + word + text.slice(at))
    if (round % 7 === 0) {void people[(index + 1) % people.length].load()}
    await vi.advanceTimersByTimeAsync(120)
  }
  await vi.advanceTimersByTimeAsync(20_000)
  for (const document of people) {void document.load()}
  await vi.advanceTimersByTimeAsync(2000)
  for (const document of people) {
    expect(textOf(document)).toBe(server.content)
    expect(document.state().status).toBe('saved')
  }
  const found = new Set(server.content.match(/p\dr\d+/g))
  expect(words.filter(word => !found.has(word))).toEqual([])
})

it('only takes back what you typed yourself', async () => {
  const [ada, bob] = await Promise.all([open(), open()])
  ada.type('Start here.\n')
  await vi.advanceTimersByTimeAsync(1000)
  void bob.load()
  await vi.advanceTimersByTimeAsync(1000)
  bob.type('Please. Start here.\n')
  await vi.advanceTimersByTimeAsync(1000)
  void ada.load()
  await vi.advanceTimersByTimeAsync(1000)
  ada.undo()
  expect(textOf(ada)).toBe('Please. Start.\n')
  ada.redo()
  expect(textOf(ada)).toBe('Please. Start here.\n')
})

it('asks only when both changed the same place while the server was away', async () => {
  const ada = await open()
  server.off = true
  ada.type('Start. Mine.\n')
  await vi.advanceTimersByTimeAsync(1000)
  expect(ada.state().status).toBe('failed')
  Object.assign(server, { off: false, content: 'Theirs. Start.\n', version: 9 })
  void ada.load()
  await vi.advanceTimersByTimeAsync(1000)
  expect(server.content).toBe('Theirs. Start. Mine.\n')

  server.off = true
  ada.type('Theirs. Start. Yours.\n')
  await vi.advanceTimersByTimeAsync(1000)
  Object.assign(server, { off: false, content: 'Theirs. Start. Ours.\n', version: 20 })
  void ada.load()
  await vi.advanceTimersByTimeAsync(1000)
  expect(ada.state().status).toBe('conflict')
  expect(server.content).toBe('Theirs. Start. Ours.\n')
  void ada.resolve('mine')
  await vi.advanceTimersByTimeAsync(1000)
  expect(server.content).toBe('Theirs. Start. Yours.\n')
  expect(ada.state().status).toBe('saved')
})

it('keeps the cursors of others at their words', async () => {
  const [ada, bob] = await Promise.all([open(), open()])
  const where = () => ada.state().cursors.map(({ name, at, end }) => name + ':' + textOf(ada).slice(at, end))
  ada.type('Start and go on.\n')
  // Not saved yet, so it is in front of the place that the others know.
  bob.select(0, 5)
  ada.point([{ name: 'bob', ...bob.cursor() }])
  expect(where()).toEqual(['bob:Start'])
  ada.type('Now: Start and go on.\n')
  expect(where()).toEqual(['bob:Start'])
  await vi.advanceTimersByTimeAsync(1000)
  // Bob is a version behind.
  bob.select(5)
  ada.point([{ name: 'bob', ...bob.cursor() }])
  expect(ada.state().cursors).toMatchObject([{ at: 10, end: 10, moves: 2 }])
  void bob.load()
  await vi.advanceTimersByTimeAsync(1000)
  bob.type('Now: Start here and go on.\n')
  bob.select(15)
  await vi.advanceTimersByTimeAsync(1000)
  // Ada hears of his cursor before she has the text it is in.
  ada.point([{ name: 'bob', ...bob.cursor() }])
  void ada.load()
  await vi.advanceTimersByTimeAsync(1000)
  expect(ada.state().cursors).toMatchObject([{ at: 15 }])
  expect(textOf(ada).slice(0, 15)).toBe('Now: Start here')
  ada.point([{ name: 'bob' }])
  expect(ada.state().cursors).toEqual([])
})
