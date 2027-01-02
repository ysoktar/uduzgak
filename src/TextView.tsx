import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Node } from './api'
import { usePolling } from './hooks'
import { Markdown } from './markdown'
import { offerSpot, spotMoved, useOthers } from './presence'
import { colorOf } from './tasks'
import { openTextDocument } from './text-document'
import type { Cursor, TextDocument } from './text-document'
import { Notice } from './ui'

const stateNames = { saved: 'Saved', saving: 'Saving…', conflict: 'Not saved', failed: 'Not saved' }

/** The same text once more, invisible, behind the field. Only the cursors and selections of the others show. */
function Cursors({ text, cursors }: { text: string; cursors: Array<Cursor> }) {
  const places = [...new Set([0, text.length, ...cursors.flatMap(({ at, end }) => [at, end])])].toSorted((a, b) => a - b)
  return <>{places.map((place, index) => {
    const next = places[index + 1] ?? place
    const selecting = cursors.find(({ at, end }) => Math.min(at, end) <= place && Math.max(at, end) >= next && next > place)
    return <Fragment key={index}>
      {cursors.map(({ name, end, moves }) => end === place && <span key={name} className="cursor" style={colorOf(name)}>
        {/* A new one each time, so the name shows again for a moment. */}
        <span key={moves} className="who" data-below={!text.slice(0, place).includes('\n')}>{name}</span>
      </span>)}
      {selecting ? <mark style={colorOf(selecting.name)}>{text.slice(place, next)}</mark> : text.slice(place, next)}
    </Fragment>
  })}{'\n'}</>
}

/** React would put the cursor at the end whenever someone else types, so the field takes each change itself. */
function Editor({ document, text, cursors, label, placeholder }: { document: TextDocument; text: string; cursors: Array<Cursor>; label: string; placeholder: string }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [initial] = useState(() => document.state().text)
  const behind = useRef<HTMLDivElement>(null)
  const shown = cursors.length > 0
  useEffect(() => document.follow((edit, own) => {
    const element = field.current
    if (!element) {return}
    for (const { at, remove, insert } of edit.toReversed()) {element.setRangeText(insert, at, at + remove, own ? 'end' : 'preserve')}
  }), [document])
  useEffect(() => {
    function select() {
      const element = field.current
      if (!element || window.document.activeElement !== element) {return}
      const { selectionStart, selectionEnd, selectionDirection } = element
      if (selectionDirection === 'backward') {document.select(selectionEnd, selectionStart)} else {document.select(selectionStart, selectionEnd)}
    }
    window.document.addEventListener('selectionchange', select)
    return () => {
      window.document.removeEventListener('selectionchange', select)
      document.select()
    }
  }, [document])
  function scroll() {
    if (behind.current && field.current) {behind.current.scrollTop = field.current.scrollTop}
  }
  useEffect(scroll, [shown, text])
  return <div className="editor">
    {shown && <div ref={behind} className="cursors" aria-hidden="true"><Cursors text={text} cursors={cursors} /></div>}
    <textarea ref={field} aria-label={label} defaultValue={initial} placeholder={placeholder} spellCheck
      onScroll={scroll}
      onInput={event => document.type(event.currentTarget.value)}
      onCompositionStart={() => document.compose(true)}
      onCompositionEnd={() => document.compose(false)}
      onKeyDown={event => {
        // The browser forgets what was typed when someone else's text arrives.
        const key = event.key.toLowerCase()
        if (!(event.ctrlKey || event.metaKey) || event.altKey || !['z', 'y'].includes(key)) {return}
        event.preventDefault()
        if (key === 'y' || event.shiftKey) {document.redo()} else {document.undo()}
      }} />
  </div>
}

export function TextView({ node }: { node: Node }) {
  const [document] = useState(() => openTextDocument(node.path))
  const others = useOthers()
  useEffect(() => document.point(others), [document, others])
  useEffect(() => offerSpot(document.cursor), [document])
  useEffect(() => document.onCursor(spotMoved), [document])
  const { text, status, error, cursors } = useSyncExternalStore(document.subscribe, document.state)
  usePolling(document.load, 4)
  useEffect(() => {
    function leave(event: BeforeUnloadEvent) {
      if (!document.changed()) {return}
      void document.save()
      event.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('beforeunload', leave)
      void document.save()
    }
  }, [document])
  // Text that was typed before the server went away is not taken from under the cursor.
  const editable = node.access === 'edit' || (node.copy === true && document.changed())
  const formatted = node.kind === 'doc'
  const [reading, setReading] = useState<boolean>()
  if (text === undefined) {return error ? <Notice alert>{error}</Notice> : null}
  const showReader = !editable || (reading ?? (formatted && text !== ''))
  return <div className="text">
    {editable && <div className="toolbar">
      {formatted && <fieldset className="switch">
        <legend className="hidden">Mode</legend>
        <label><input type="radio" name="mode" checked={showReader} onChange={() => setReading(true)} />Read</label>
        <label><input type="radio" name="mode" checked={!showReader} onChange={() => setReading(false)} />Edit</label>
      </fieldset>}
      <span className="save-state" role="status">{stateNames[status]}</span>
    </div>}
    {status === 'conflict' && <div className="notice" data-alert="true" role="alert">
      <span>While the server was away, someone else changed the same place.</span>
      <button type="button" onClick={() => {void document.resolve('mine')}}>Keep my text</button>
      <button type="button" onClick={() => {void document.resolve('theirs')}}>Use their text</button>
    </div>}
    {error && status !== 'conflict' && <div className="notice" data-alert="true" role="alert">
      <span>{error}</span>{status === 'failed' && <button type="button" onClick={() => {void document.save()}}>Save again</button>}
    </div>}
    {showReader ? <article>{formatted ? <Markdown text={text} /> : <pre className="plain">{text}</pre>}
      {!text.trim() && <p className="empty">This file is empty.</p>}</article>
      : <Editor document={document} text={text} cursors={cursors} label={node.name} placeholder={formatted ? '# Heading\n\nWrite in Markdown.' : 'Write something.'} />}
  </div>
}
