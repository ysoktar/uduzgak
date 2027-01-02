import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Node } from './api'
import { usePolling } from './hooks'
import { Markdown } from './markdown'
import { openTextDocument } from './text-document'
import type { TextDocument } from './text-document'
import { Notice } from './ui'

const stateNames = { saved: 'Saved', saving: 'Saving…', conflict: 'Not saved', failed: 'Not saved' }

/** React would put the cursor at the end whenever someone else types, so the field takes each change itself. */
function Editor({ document, label, placeholder }: { document: TextDocument; label: string; placeholder: string }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const [initial] = useState(() => document.state().text)
  useEffect(() => document.follow((edit, own) => {
    const element = field.current
    if (!element) {return}
    for (const { at, remove, insert } of edit.toReversed()) {element.setRangeText(insert, at, at + remove, own ? 'end' : 'preserve')}
  }), [document])
  return <textarea ref={field} aria-label={label} defaultValue={initial} placeholder={placeholder} spellCheck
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
}

export function TextView({ node }: { node: Node }) {
  const [document] = useState(() => openTextDocument(node.path))
  const { text, status, error } = useSyncExternalStore(document.subscribe, document.state)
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
      : <Editor document={document} label={node.name} placeholder={formatted ? '# Heading\n\nWrite in Markdown.' : 'Write something.'} />}
  </div>
}
