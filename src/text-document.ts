import { change, isUnreachable, read, readText } from './api'
import type { Here } from './api'
import { messageOf } from './hooks'
import { applyEdit, clash, diff, invert, placeAfter, rebase } from './text-merge'
import type { Edit } from './text-merge'

export interface TextState {
  text?: string
  status: 'saved' | 'saving' | 'conflict' | 'failed'
  error?: string
  /** Where the others are in the text on screen. */
  cursors: Array<Cursor>
}

/** From "at" to "end" is selected. "moves" counts how often the person moved it. */
export interface Cursor { name: string; at: number; end: number; moves: number }

/** An edit that takes one of your own back, or brings it again. */
interface Step { edit: Edit; time: number }

const maxSteps = 500
/** So many older versions of the text, for the cursors of people who are a little behind. */
const maxPast = 50
/** A large text takes longer to send, so it goes less often. */
const delayOf = (text: string) => 250 + text.length / 1000
/** Fields only know this kind of line ending. */
const tidy = ({ content, revision }: { content: string; revision: string }) => ({ content: content.replaceAll('\r\n', '\n'), revision })

/** Where the cursor of someone else goes. What is added right in front of it is theirs, unless it is "mine". A selection keeps its words. */
function follow(edit: Edit, { at, end }: { at: number; end: number }, mine: boolean) {
  if (at === end) {
    const place = placeAfter(edit, at, mine)
    return { at: place, end: place }
  }
  return { at: placeAfter(edit, at, at > end), end: placeAfter(edit, end, end > at) }
}

/**
 * One open text file: what is on screen, and the last version the server confirmed.
 * When several people type, each puts the changes of the others into their own text.
 */
export function openTextDocument(path: string) {
  let state: TextState = { status: 'saved', cursors: [] }
  let saved = { content: '', revision: '' }
  let saving = false
  let unreachable = false
  /** While someone composes a letter from several keys, the field must not change. */
  let composing = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let calm: ReturnType<typeof setTimeout> | undefined
  let undoable: Array<Step> = []
  let redoable: Array<Step> = []
  /** What led from each version to the next one. */
  let past: Array<{ revision: string; edit: Edit; mine: boolean }> = []
  let others: Array<Here> = []
  const placed = new Map<string, string>()
  /** Your own cursor on screen. */
  let own: { at: number; end: number } | undefined
  const moved = new Set<() => void>()
  const listeners = new Set<() => void>()
  const fields = new Set<(edit: Edit, own: boolean) => void>()

  function set(next: Partial<TextState>) {
    state = { ...state, ...next }
    for (const listener of listeners) {listener()}
  }
  const changed = () => state.text !== undefined && state.text !== saved.content

  function cursorsAfter(edit: Edit, mine: boolean) {
    return state.cursors.map(cursor => ({ ...cursor, ...follow(edit, cursor, mine) }))
  }

  /** Changes the text on screen, without a person typing it. */
  function put(edit: Edit, mine = false) {
    if (!edit.length) {return}
    const cursors = cursorsAfter(edit, mine)
    for (const field of fields) {field(edit, mine)}
    set({ text: applyEdit(state.text ?? '', edit), cursors })
  }

  /** Keeps what the server has now. */
  function advance(next: typeof saved, mine: boolean) {
    past = [...past.slice(-maxPast), { revision: saved.revision, edit: diff(saved.content, next.content), mine }]
    saved = next
  }

  /** Puts the cursors of the others where they are in the text on screen. One from a version that is not here yet waits. */
  function place() {
    const known = new Map(state.cursors.map(cursor => [cursor.name, cursor]))
    const mine = diff(saved.content, state.text ?? '')
    const cursors = others.flatMap((other): Array<Cursor> => {
      const before = known.get(other.name)
      const { name, at, end, revision } = other
      if (at === undefined || end === undefined) {
        placed.delete(name)
        return []
      }
      const key = JSON.stringify(other)
      if (before && placed.get(name) === key) {return [before]}
      const start = past.findLastIndex(version => version.revision === revision)
      if (start === -1 && revision !== saved.revision) {return before ? [before] : []}
      const since = revision === saved.revision ? [] : past.slice(start)
      let now = { at, end }
      for (const version of since) {now = follow(version.edit, now, version.mine)}
      now = follow(mine, now, true)
      const last = state.text?.length ?? 0
      placed.set(name, key)
      return [{ name, at: Math.min(now.at, last), end: Math.min(now.end, last), moves: (before?.moves ?? 0) + 1 }]
    })
    if (JSON.stringify(cursors) !== JSON.stringify(state.cursors)) {set({ cursors })}
  }

  function point(at?: number, end = at) {
    own = at === undefined || end === undefined ? undefined : { at, end }
    for (const listener of moved) {listener()}
  }

  /** Says "Saved" only once someone stops, so it does not flicker while they type. */
  function settle() {
    clearTimeout(calm)
    calm = setTimeout(() => {if (!changed() && state.status === 'saving') {set({ status: 'saved' })}}, 400)
  }

  /** Your own steps still have to fit the text after someone else changed it. */
  function shift(steps: Array<Step>, by: Edit) {
    let other = by
    return steps.toReversed().map(({ edit, time }) => {
      const moved = { edit: rebase(edit, other, true), time }
      other = rebase(other, edit, false)
      return moved
    }).toReversed()
  }

  /** Puts the changes of others into the text on screen. False when a person has to decide. */
  function merge(theirs: typeof saved) {
    if (state.text === undefined) {
      saved = theirs
      set({ text: theirs.content })
      place()
      return true
    }
    const mine = diff(saved.content, state.text)
    const others = diff(saved.content, theirs.content)
    // While the server was away, both may have written something else in the same place.
    if (unreachable && clash(mine, others)) {return false}
    const incoming = rebase(others, mine, false)
    undoable = shift(undoable, incoming)
    redoable = shift(redoable, incoming)
    advance(theirs, false)
    put(incoming)
    place()
    return true
  }

  function schedule() {
    timer ??= setTimeout(() => {void save()}, delayOf(state.text ?? ''))
  }

  async function save(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    const content = state.text
    if (saving || composing || content === undefined || !changed()) {return}
    saving = true
    set({ status: 'saving' })
    try {
      const answer = await change('text', path, { content, revision: saved.revision })
      if (answer.content === undefined) {
        advance({ content, revision: answer.revision }, true)
        place()
        for (const listener of moved) {listener()}
      }
      else if (!composing && !merge(tidy({ content: answer.content, revision: answer.revision }))) {
        set({ status: 'conflict', error: undefined })
        return
      }
      unreachable = false
      set({ error: undefined })
      settle()
    } catch (error) {
      unreachable = isUnreachable(error)
      set({ status: 'failed', error: messageOf(error) })
      return
    } finally {saving = false}
    // Text typed while the request was on its way still needs saving.
    await save()
  }

  function typed(text: string) {
    set({ text, status: state.status === 'conflict' ? 'conflict' : 'saving' })
    if (state.status === 'conflict') {return}
    if (changed()) {schedule()}
    else {settle()}
  }

  /** Takes back what was typed in one go. */
  function step(from: Array<Step>, to: Array<Step>) {
    let last = from.at(-1)
    const start = last?.time ?? 0
    for (let next = last; next && last && Math.abs(last.time - next.time) < 1000 && Math.abs(start - next.time) < 5000; next = from.at(-1)) {
      last = from.pop()
      to.push({ edit: invert(next.edit, state.text ?? ''), time: next.time })
      put(next.edit, true)
    }
    typed(state.text ?? '')
  }

  return {
    changed, save,
    state: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {listeners.delete(listener)}
    },
    /** A field keeps its own text. It hears of every change that was not typed into it. */
    follow: (field: (edit: Edit, own: boolean) => void) => {
      fields.add(field)
      return () => {fields.delete(field)}
    },
    /** Shows what others changed, also while someone types. */
    load: async () => {
      // The server may be back.
      if (unreachable && state.status === 'failed') {
        await save()
        return
      }
      if (saving || composing || state.status === 'conflict') {return}
      const started = saved.revision
      const typing = changed()
      try {
        const document = tidy(await (typing ? readText(path) : read('text', path)))
        // Without the server, this can be an older copy. That is no reason to change what someone began to type.
        if (saving || composing || started !== saved.revision || (changed() && !typing)) {return}
        if (document.revision !== started) {merge(document)}
        if (state.error && state.status !== 'failed') {set({ error: undefined })}
      } catch (error) {set({ error: messageOf(error) })}
    },
    /** Shows where the others are. */
    point: (next: Array<Here>) => {
      others = next
      place()
    },
    /** You moved your cursor, or left the field. */
    select: point,
    /** Your cursor in the version the server has, which is the one the others know. */
    cursor: () => {
      if (!own || !saved.revision) {return {}}
      const back = invert(diff(saved.content, state.text ?? ''), saved.content)
      return { at: placeAfter(back, own.at, false), end: placeAfter(back, own.end, false), revision: saved.revision }
    },
    /** Calls back when your cursor moved, or the others can see more of what you typed. */
    onCursor: (listener: () => void) => {
      moved.add(listener)
      return () => {moved.delete(listener)}
    },
    type: (text: string) => {
      const edit = diff(text, state.text ?? '')
      if (!edit.length) {return}
      set({ cursors: cursorsAfter(invert(edit, text), true) })
      undoable = [...undoable.slice(-maxSteps), { edit, time: Date.now() }]
      redoable = []
      typed(text)
    },
    compose: (now: boolean) => {
      composing = now
      if (!now && changed()) {schedule()}
    },
    undo: () => step(undoable, redoable),
    redo: () => step(redoable, undoable),
    resolve: async (keep: 'mine' | 'theirs') => {
      try {
        const document = tidy(await readText(path))
        advance(document, false)
        unreachable = false
        if (keep === 'theirs') {
          put(diff(state.text ?? '', document.content))
          undoable = []
          redoable = []
        }
        set({ status: 'saving', error: undefined })
        settle()
        await save()
      } catch (error) {set({ error: messageOf(error) })}
    },
  }
}

export type TextDocument = ReturnType<typeof openTextDocument>
