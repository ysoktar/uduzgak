import { change, isUnreachable, read, readText } from './api'
import { messageOf } from './hooks'
import { applyEdit, clash, diff, invert, rebase } from './text-merge'
import type { Edit } from './text-merge'

export interface TextState {
  text?: string
  status: 'saved' | 'saving' | 'conflict' | 'failed'
  error?: string
}

/** An edit that takes one of your own back, or brings it again. */
interface Step { edit: Edit; time: number }

const maxSteps = 500
/** A large text takes longer to send, so it goes less often. */
const delayOf = (text: string) => 250 + text.length / 1000
/** Fields only know this kind of line ending. */
const tidy = ({ content, revision }: { content: string; revision: string }) => ({ content: content.replaceAll('\r\n', '\n'), revision })

/**
 * One open text file: what is on screen, and the last version the server confirmed.
 * When several people type, each puts the changes of the others into their own text.
 */
export function openTextDocument(path: string) {
  let state: TextState = { status: 'saved' }
  let saved = { content: '', revision: '' }
  let saving = false
  let unreachable = false
  /** While someone composes a letter from several keys, the field must not change. */
  let composing = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let calm: ReturnType<typeof setTimeout> | undefined
  let undoable: Array<Step> = []
  let redoable: Array<Step> = []
  const listeners = new Set<() => void>()
  const fields = new Set<(edit: Edit, own: boolean) => void>()

  function set(next: Partial<TextState>) {
    state = { ...state, ...next }
    for (const listener of listeners) {listener()}
  }
  const changed = () => state.text !== undefined && state.text !== saved.content

  /** Changes the text on screen, without a person typing it. */
  function put(edit: Edit, own = false) {
    if (!edit.length) {return}
    for (const field of fields) {field(edit, own)}
    set({ text: applyEdit(state.text ?? '', edit) })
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
      return true
    }
    const mine = diff(saved.content, state.text)
    const others = diff(saved.content, theirs.content)
    // While the server was away, both may have written something else in the same place.
    if (unreachable && clash(mine, others)) {return false}
    const incoming = rebase(others, mine, false)
    undoable = shift(undoable, incoming)
    redoable = shift(redoable, incoming)
    saved = theirs
    put(incoming)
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
      if (answer.content === undefined) {saved = { content, revision: answer.revision }}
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
    type: (text: string) => {
      const edit = diff(text, state.text ?? '')
      if (!edit.length) {return}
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
        saved = document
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
