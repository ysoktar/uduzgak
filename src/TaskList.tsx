import { Fragment, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { maxTitle, readTitle } from '../shared/task-list.mjs'
import type { Section, Task } from '../shared/task-list.mjs'
import { useStored } from './hooks'
import { Icon } from './icons'
import { NameField } from './items'
import { OthersAt } from './Others'
import { AddButton, AddForm, columns, dragSource, dropTarget, Fields, progressOf } from './tasks'
import type { Draft, Edit, TaskViewProps } from './tasks'
import { Menu } from './ui'

interface RowProps extends TaskViewProps { task: Task }

export function Check({ task, editable, edit }: Pick<RowProps, 'task' | 'editable' | 'edit'>) {
  return <input type="checkbox" aria-label={task.title} checked={task.status === 'done'} disabled={!editable}
    ref={element => {if (element) {element.indeterminate = task.status === 'doing'}}}
    onChange={event => {void edit({ id: task.id, changes: { status: event.target.checked ? 'done' : 'todo' } })}} />
}

/** The title as a field, in the place of the title. Enter and clicking elsewhere save, Escape does not. */
function TitleField({ task, edit, close, next }: { task: Task; edit: Edit; close: (title?: string, kept?: boolean) => void; next: () => void }) {
  const [text, setText] = useState(task.title)
  const finished = useRef(false)
  function finish(save: boolean) {
    // Closing the field also takes the focus from it.
    if (finished.current) {return}
    finished.current = true
    const title = text.trim()
    if (!save || !title || title === task.title) {
      close(undefined, !save)
      return
    }
    close(readTitle(title).title)
    void edit({ id: task.id, changes: { title } }).then(() => close())
  }
  return <textarea className="title-field" aria-label="Title" rows={1} maxLength={maxTitle} value={text} autoFocus
    onFocus={event => event.target.setSelectionRange(text.length, text.length)}
    onChange={event => setText(event.target.value.replaceAll('\n', ' '))}
    onBlur={() => finish(true)}
    onKeyDown={event => {
      if (event.key === 'Escape') {finish(false)}
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) {return}
      event.preventDefault()
      finish(true)
      next()
    }} />
}

/** Where someone is typing a new task: before a task, below the subtasks of one, or at the end of a section. */
type Spot = { before: number } | { parent: number } | { section: string | null }

interface ListProps extends TaskViewProps {
  tasks: Array<Task>
  spot?: Spot
  setSpot: (spot?: Spot) => void
  /** Folded tasks and sections, by ID. */
  isFolded: (id: string) => boolean
  fold: (id: string) => void
}

function indent(depth: number) {
  const style: React.CSSProperties & Record<'--depth', number> = { '--depth': depth }
  return style
}

/** With a "place" it is not among the tasks of its list, so it cannot move there. */
export function TaskRow({ task, parent, above, below, depth, next, place, ...list }: ListProps & {
  task: Task; parent?: Task; above?: Task; below?: Task; depth: number; next: () => void; place?: ReactNode
}) {
  const { editable, edit, open, names, keyOf, subtasksOf, setSpot, isFolded, fold } = list
  const [editing, setEditing] = useState(false)
  // The new title shows while it is being saved.
  const [saving, setSaving] = useState<string>()
  const [cancelled, setCancelled] = useState(false)
  const progress = progressOf(subtasksOf(task))
  return <li data-status={task.status} style={indent(depth)} {...dragSource(task, editable && !editing && !place)}
    {...(editable && !place ? dropTarget(id => {void edit({ id, before: task.id })}) : {})}>
    <Check task={task} editable={editable} edit={edit} />
    <div className="task-body">
      <div className="title-cell">
        {editing ? <TitleField task={task} edit={edit} next={next} close={(title, kept = false) => {
          setSaving(title)
          setCancelled(kept)
          setEditing(false)
        }} /> : <button type="button" className="task-title" autoFocus={cancelled} title={editable ? 'Change the title' : undefined}
          onClick={() => {if (editable) {setEditing(true)} else {open(task)}}}><span>{saving ?? task.title}</span></button>}
        {progress && (place ? <button type="button" className="quiet chip progress" title="Subtasks" onClick={() => open(task)}>
          <Icon name="list" />{progress}<span className="hidden"> subtasks of {task.title} done</span>
        </button> : <button type="button" className="quiet chip progress" aria-expanded={!isFolded(task.id)} title="Show or hide the subtasks" onClick={() => fold(task.id)}>
          <Icon name="chevron" />{progress}<span className="hidden"> subtasks of {task.title} done</span>
        </button>)}
        <OthersAt spot={task.id} />
        {place}
      </div>
      <span className="task-note" data-empty={!task.note}>{(editable || task.note) && <button type="button" className="quiet chip" title="Note" onClick={() => open(task)}>
        <Icon name="note" /><span className="hidden">{task.note ? 'Open the note' : 'Add a note'}</span>
      </button>}</span>
      <Fields task={task} names={names} set={editable ? changes => {void edit({ id: task.id, changes })} : undefined} />
    </div>
    {editable && <Menu label={'Actions for ' + task.title}>
      <button type="button" onClick={() => open(task)}>Open</button>
      {!depth && !place && <button type="button" onClick={() => {
        if (isFolded(task.id)) {fold(task.id)}
        setSpot({ parent: keyOf(task) })
      }}>Add a subtask</button>}
      {columns.map(({ status, name }) => status !== task.status &&
        <button type="button" key={status} onClick={() => {void edit({ id: task.id, changes: { status } })}}>Mark as {name.toLowerCase()}</button>)}
      {above && <button type="button" onClick={() => {void edit({ id: task.id, before: above.id })}}>Move up</button>}
      {below && <button type="button" onClick={() => {void edit({ id: below.id, before: task.id })}}>Move down</button>}
      {!depth && above && !progress && <button type="button" onClick={() => {void edit({ id: task.id, parent: above.id })}}>Put under “{above.title}”</button>}
      {parent && <button type="button" onClick={() => {void edit({ id: task.id, parent: null })}}>Take out of “{parent.title}”</button>}
      <button type="button" className="danger" onClick={() => {void edit({ id: task.id, remove: true })}}>Delete</button>
    </Menu>}
  </li>
}

/** Tasks next to each other, each with its subtasks below it. */
function Rows({ of, parent, depth = 0, end, ...list }: ListProps & { of: Array<Task>; parent?: Task; depth?: number; /** Where Enter in the last one goes on. */ end?: Spot }) {
  const { tasks, keyOf, edit, spot, setSpot, names, isFolded } = list
  const form = { names, label: parent ? 'Add a subtask' : 'Add a task', close: () => setSpot(undefined) }
  return <>
    {of.map((task, index) => <Fragment key={keyOf(task)}>
      {spot && 'before' in spot && spot.before === keyOf(task) &&
        <li style={indent(depth)}><AddForm {...form} add={added => edit({ add: { ...added, status: 'todo' }, before: task.id })} /></li>}
      <TaskRow {...list} task={task} parent={parent} depth={depth} above={of[index - 1]} below={of[index + 1]}
        next={() => setSpot(index + 1 < of.length ? { before: keyOf(of[index + 1]) } : end)} />
      {!isFolded(task.id) && <Rows {...list} of={tasks.filter(other => other.parent === task.id)} parent={task} depth={depth + 1} end={{ parent: keyOf(task) }} />}
    </Fragment>)}
    {parent && spot && 'parent' in spot && spot.parent === keyOf(parent) &&
      <li style={indent(depth)}><AddForm {...form} add={added => edit({ add: { ...added, status: 'todo' }, parent: parent.id })} /></li>}
  </>
}

/** The tasks below one heading, or above the first. */
function SectionRows({ section, of, ...list }: ListProps & { section?: Section; of: Array<Task> }) {
  const { editable, edit, names, spot, setSpot } = list
  const remaining = of.filter(task => task.status !== 'done')
  const done = of.filter(task => task.status === 'done')
  const end = { section: section?.id ?? null }
  const label = section ? 'Add a task to ' + section.name : 'Add a task'
  const add = (added: Draft) => edit({ add: { ...added, status: 'todo' }, ...end })
  return <>
    {remaining.length > 0 && <ul className="tasks"><Rows {...list} of={remaining} end={end} /></ul>}
    {editable && (spot && 'section' in spot && spot.section === end.section ? <AddForm label={label} names={names} close={() => setSpot(undefined)} add={add} />
      : <AddButton label={label} open={() => setSpot(end)}>Add task</AddButton>)}
    {done.length > 0 && <details className="done" open={!section && (remaining.length === 0 || done.length < 6)}>
      <summary>Done <span className="count">{done.length}</span></summary>
      <ul className="tasks"><Rows {...list} of={done} /></ul>
    </details>}
  </>
}

function SectionHead({ section, above, next, count, ...list }: ListProps & { section: Section; above?: Section; /** After the one below. */ next?: Section | null; count: number }) {
  const { editable, edit, isFolded, fold } = list
  const [renaming, setRenaming] = useState(false)
  const folded = isFolded('#' + section.id)
  return <header className="section-head" {...(editable ? dropTarget(id => {void edit({ id, section: section.id })}) : {})}>
    <button type="button" className="quiet twist" aria-expanded={!folded} aria-label={(folded ? 'Show ' : 'Hide ') + section.name} onClick={() => fold('#' + section.id)}><Icon name="chevron" /></button>
    <h2>{renaming ? <NameField label={'New name for ' + section.name} initial={section.name} extension="" cancel={() => setRenaming(false)} save={async name => {
      const done = await edit({ sections: { id: section.id, name } }) !== undefined
      if (done) {setRenaming(false)}
      return done
    }} /> : editable ? <button type="button" className="section-name" title="Change the name" onClick={() => setRenaming(true)}>{section.name}</button> : section.name}</h2>
    <span className="count">{count}</span>
    {editable && <Menu label={'Actions for ' + section.name}>
      <button type="button" onClick={() => setRenaming(true)}>Rename</button>
      {above && <button type="button" onClick={() => {void edit({ sections: { id: section.id, before: above.id } })}}>Move up</button>}
      {next !== undefined && <button type="button" onClick={() => {void edit({ sections: { id: section.id, before: next?.id ?? null } })}}>Move down</button>}
      <button type="button" className="danger" onClick={() => {void edit({ sections: { id: section.id, remove: true } })}}>Remove, and keep its tasks</button>
    </Menu>}
  </header>
}

export function TaskList({ path, filtered, ...props }: TaskViewProps & { path: string; tasks: Array<Task>; filtered: boolean }) {
  const { tasks, sections, editable, edit } = props
  const [spot, setSpot] = useState<Spot>()
  const [naming, setNaming] = useState(false)
  const [stored, setStored] = useStored('uduzgak.folded.' + path)
  const folded = stored ? stored.split('\n') : []
  const list = {
    ...props, spot, setSpot,
    // What someone looks for must not hide in something folded.
    isFolded: (id: string) => !filtered && folded.includes(id),
    fold: (id: string) => setStored((folded.includes(id) ? folded.filter(other => other !== id) : [...folded, id]).join('\n')),
  }
  const top = tasks.filter(task => !task.parent)
  const loose = top.filter(task => !task.section)
  return <>
    {(loose.length > 0 || !sections.length) && <section aria-label="To do"><SectionRows {...list} of={loose} /></section>}
    {sections.map((section, index) => {
      const of = top.filter(task => task.section === section.id)
      if (filtered && !of.length) {return null}
      const isLast = index === sections.length - 1
      return <section key={section.id} aria-label={section.name}>
        <SectionHead {...list} section={section} above={sections[index - 1]} next={isLast ? undefined : sections[index + 2] ?? null} count={of.filter(task => task.status !== 'done').length} />
        {!list.isFolded('#' + section.id) && <SectionRows {...list} section={section} of={of} />}
      </section>
    })}
    {editable && !filtered && (naming ? <div className="section-head new-section"><h2><NameField label="Name of the new section" placeholder="New section" extension="" cancel={() => setNaming(false)} save={async name => {
      const done = await edit({ sections: { add: name } }) !== undefined
      if (done) {setNaming(false)}
      return done
    }} /></h2></div> : <AddButton label="Add a section" open={() => setNaming(true)}>Add section</AddButton>)}
  </>
}
