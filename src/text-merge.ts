/** At "at" in the text, some characters go and others come. */
interface Splice { at: number; remove: number; insert: string }
/** What turns one text into another. In order, and every place counts in the text before the edit. */
export type Edit = Array<Splice>

/** More differences than this are treated as one. */
const maxSteps = 800

const isHalf = (text: string, at: number) => /[\uDC00-\uDFFF]/.test(text.charAt(at)) && /[\uD800-\uDBFF]/.test(text.charAt(at - 1))

/** Leaves out what is the same at both ends, without cutting an emoji in half. */
function narrow(before: string, after: string, at: number): Edit {
  if (before === after) {return []}
  const shorter = Math.min(before.length, after.length)
  let start = 0
  while (start < shorter && before.charCodeAt(start) === after.charCodeAt(start)) {start++}
  if (isHalf(before, start) || isHalf(after, start)) {start--}
  let end = 0
  while (end < shorter - start && before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)) {end++}
  if (isHalf(before, before.length - end) || isHalf(after, after.length - end)) {end--}
  return [{ at: at + start, remove: before.length - start - end, insert: after.slice(start, after.length - end) }]
}

/** The words that both have, as pairs of places, by the algorithm of Myers. Nothing when they differ too much. */
function common(a: Array<string>, b: Array<string>): Array<[number, number]> | undefined {
  const reached: Array<Map<number, number>> = []
  let best = new Map([[1, 0]])
  for (let steps = 0; steps <= Math.min(a.length + b.length, maxSteps); steps++) {
    reached.push(best)
    const next = new Map(best)
    for (let line = -steps; line <= steps; line += 2) {
      const [left, right] = [best.get(line - 1) ?? -1, best.get(line + 1) ?? -1]
      let x = line === -steps || (line !== steps && left < right) ? right : left + 1
      while (x < a.length && x - line < b.length && a[x] === b[x - line]) {x++}
      next.set(line, x)
      if (x >= a.length && x - line >= b.length) {return walkBack(a.length, b.length, reached)}
    }
    best = next
  }
  return undefined
}

function walkBack(fromX: number, fromY: number, reached: Array<Map<number, number>>) {
  const pairs: Array<[number, number]> = []
  let [x, y] = [fromX, fromY]
  for (let steps = reached.length - 1; steps >= 0; steps--) {
    const best = reached[steps]
    const line = x - y
    const [left, right] = [best.get(line - 1) ?? -1, best.get(line + 1) ?? -1]
    const before = line === -steps || (line !== steps && left < right) ? line + 1 : line - 1
    const startX = steps ? best.get(before) ?? 0 : 0
    const startY = steps ? startX - before : 0
    while (x > startX && y > startY) {pairs.push([--x, --y])}
    x = startX
    y = startY
  }
  return pairs.toReversed()
}

const wordsOf = (text: string) => text.match(/[\p{L}\p{N}\p{M}_]+|[^]/gu) ?? []

const isLetter = (text: string, at: number) => /[\p{L}\p{N}\p{M}_]/u.test(text.charAt(at))

/**
 * "the there" can be "the " added before "there", or "e the" added inside it. Both give the same text,
 * but only the first is what someone typed, and keeps the words of two people apart.
 */
function alignToWords(text: string, splice: Splice, from: number): Splice {
  const { at, remove, insert } = splice
  if (remove && insert) {return splice}
  const block = insert || text.slice(at, at + remove)
  const edges = (place: number, moved: string) =>
    Number(!isLetter(text, place - 1) || !isLetter(moved, 0)) + Number(!isLetter(moved, moved.length - 1) || !isLetter(text, place + remove))
  let [best, moved, place] = [splice, block, at]
  let score = edges(at, block)
  while (score < 2 && place > from && at - place < 200 && text.charAt(place - 1) === moved.at(-1)) {
    place--
    moved = moved.slice(-1) + moved.slice(0, -1)
    if (edges(place, moved) > score && !isHalf(text, place) && !isHalf(moved, moved.length)) {
      score = edges(place, moved)
      best = { at: place, remove, insert: insert && moved }
    }
  }
  return best
}

/** What changed, word by word, so that changes in different places stay apart. */
export function diff(before: string, after: string): Edit {
  let end = 0
  return compare(before, after).map(splice => {
    const aligned = alignToWords(before, splice, end)
    end = aligned.at + aligned.remove
    return aligned
  })
}

function compare(before: string, after: string): Edit {
  const [whole] = narrow(before, after, 0)
  if (!whole) {return []}
  // Starts and ends between words, or the words in between would not line up.
  let start = whole.at
  while (isLetter(before, start - 1)) {start--}
  let end = whole.at + whole.remove
  while (end < before.length && isLetter(before, end)) {end++}
  const middle = before.slice(start, end)
  const next = after.slice(start, after.length - (before.length - end))
  const [a, b] = [wordsOf(middle), wordsOf(next)]
  const pairs = common(a, b)
  if (!pairs) {return [whole]}
  const changes: Array<{ at: number; old: string; new: string }> = []
  let [x, y, at] = [0, 0, start]
  for (const [nextX, nextY] of [...pairs, [a.length, b.length]]) {
    const change = { at, old: a.slice(x, nextX).join(''), new: b.slice(y, nextY).join('') }
    const last = changes.at(-1)
    const gap = last && before.slice(last.at + last.old.length, at)
    // "red car" became "blue bike": the space stayed by chance.
    if (last && change.old && change.new && last.old && last.new && gap !== undefined && !gap.trim()) {
      last.old += gap + change.old
      last.new += gap + change.new
    } else if (change.old || change.new) {changes.push(change)}
    at += change.old.length + (a[nextX]?.length ?? 0)
    x = nextX + 1
    y = nextY + 1
  }
  return changes.flatMap(change => narrow(change.old, change.new, change.at))
}

export function applyEdit(text: string, edit: Edit) {
  let result = ''
  let done = 0
  for (const { at, remove, insert } of edit) {
    result += text.slice(done, at) + insert
    done = at + remove
  }
  return result + text.slice(done)
}

/** What takes an edit of this text back. */
export function invert(edit: Edit, text: string): Edit {
  let shift = 0
  return edit.map(({ at, remove, insert }) => {
    const back = { at: at + shift, remove: insert.length, insert: text.slice(at, at + remove) }
    shift += insert.length - remove
    return back
  })
}

/** Where new text goes after the other edit. "first" decides when both add something at the same place. */
function placeAfter(other: Edit, at: number, first: boolean) {
  let shift = 0
  for (const { at: start, remove, insert } of other) {
    if (start > at || (start === at && first)) {break}
    if (start === at || at < start + remove) {return start + shift + insert.length}
    shift += insert.length - remove
  }
  return at + shift
}

/** The same edit, for the text as it is after the other one. Nobody's new text is lost. */
export function rebase(edit: Edit, other: Edit, first: boolean): Edit {
  const result: Edit = []
  function add(splice: Splice) {
    const last = result.at(-1)
    if (last && last.at + last.remove === splice.at && (!splice.insert || !last.remove)) {
      last.insert += splice.insert
      last.remove += splice.remove
    } else {result.push(splice)}
  }
  for (const { at, remove, insert } of edit) {
    if (insert) {add({ at: placeAfter(other, at, first), remove: 0, insert })}
    let from = at
    const end = at + remove
    let shift = 0
    // What the other one removed is gone already, and what they added in between stays.
    for (const splice of other) {
      const until = Math.min(end, splice.at)
      if (until > from) {
        add({ at: from + shift, remove: until - from, insert: '' })
        from = until
      }
      if (splice.at >= end) {break}
      from = Math.max(from, splice.at + splice.remove)
      shift += splice.insert.length - splice.remove
    }
    if (end > from) {add({ at: from + shift, remove: end - from, insert: '' })}
  }
  return result
}

/** Whether both changed the same place. */
export function clash(a: Edit, b: Edit) {
  return a.some(one => b.some(other => one.at <= other.at + other.remove && other.at <= one.at + one.remove))
}
