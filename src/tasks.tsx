import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { CSSProperties, DragEvent, ReactNode } from 'react'
import { maxTitle } from '../shared/task-list.mjs'
import type { Section, Status, Task, TaskEdit, TaskFields } from '../shared/task-list.mjs'
import { dueDate, inDays, isoDate } from './format'
import { Icon } from './icons'
import type { IconName } from './icons'
import { Menu } from './ui'

export const columns: Array<{ status: Status; name: string }> = [
  { status: 'todo', name: 'To do' }, { status: 'doing', name: 'Doing' }, { status: 'done', name: 'Done' },
]
const dragType = 'application/x-uduzgak-task'

/** Saves a change and returns the ID of the changed task, or nothing when it failed. */
export type Edit = (edit: TaskEdit) => Promise<string | undefined>
export interface TaskViewProps {
  editable: boolean
  edit: Edit
  open: (task: Task) => void
  /** Stays the same when the title, and with it the ID, changes. */
  keyOf: (task: Task) => number
  /** Who can be assigned. */
  names: Array<string>
  sections: Array<Section>
  /** Directly below a task, also those that a filter hides. */
  subtasksOf: (task: Task) => Array<Task>
}

/** Everyone has their own color. */
export function colorOf(name: string) {
  const hue = Array.from(name).reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7)
  const style: CSSProperties & Record<'--hue', number> = { '--hue': hue }
  return style
}

/** Two letters and a color, so a few people fit where one name would. */
export function Badge({ name }: { name: string }) {
  const parts = name.split(/[._-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)
  return <span className="badge" aria-hidden="true" style={colorOf(name)}>{letters}</span>
}

/** One person has their name next to the badge. Several have only badges, and their names show when you point at them. */
export function Badges({ names }: { names: Array<string> }) {
  const shown = names.length > 4 ? names.slice(0, 3) : names
  return <span className="badges" title={names.map(name => '@' + name).join(', ')}>
    {shown.map(name => <Badge key={name} name={name} />)}
    {names.length > shown.length && <span aria-hidden="true">+{names.length - shown.length}</span>}
    {names.length === 1 ? <span className="badge-name">{names[0]}</span> : <span className="hidden">{names.join(', ')}</span>}
  </span>
}

/** Who can be assigned, and who is although they left the folder. */
export function everyone(names: Array<string>, { assignees = [] }: Pick<TaskFields, 'assignees'>) {
  return [...new Set([...names, ...assignees])]
}

/** "2/5" for a task with five subtasks, two of them done. */
export function progressOf(subtasks: Array<Task>) {
  return subtasks.length ? subtasks.filter(({ status }) => status === 'done').length + '/' + subtasks.length : undefined
}

export function Tags({ task, progress, section }: { task: Task; progress?: string; section?: string }) {
  const due = task.due ? dueDate(task.due) : undefined
  const late = due?.late && task.status !== 'done'
  return <span className="tags">
    {section && <span>{section}</span>}
    {progress && <span title="Subtasks done"><Icon name="list" />{progress}</span>}
    {task.priority && <span data-priority={task.priority}><Icon name="flag" />{task.priority === 'high' ? 'High' : 'Low'}</span>}
    {due && <span data-late={late}><Icon name="date" />{late && 'Late, '}{due.label}</span>}
    {task.assignees && <span><Badges names={task.assignees} /></span>}
    {task.note && <span title="Has a note"><Icon name="note" /><span className="hidden">Has a note</span></span>}
  </span>
}

export function dragSource(task: Task, editable: boolean) {
  return {
    // Tells the others which task you are at.
    'data-task': task.id,
    draggable: editable,
    onDragStart(event: DragEvent) {
      event.dataTransfer.setData(dragType, task.id)
      event.dataTransfer.effectAllowed = 'move'
    },
  }
}

export function dropTarget(drop: (id: string) => void) {
  return {
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!event.dataTransfer.types.includes(dragType)) {return}
      event.preventDefault()
      event.currentTarget.dataset.drop = 'true'
    },
    onDragLeave(event: DragEvent<HTMLElement>) {delete event.currentTarget.dataset.drop},
    onDrop(event: DragEvent<HTMLElement>) {
      const id = event.dataTransfer.getData(dragType)
      delete event.currentTarget.dataset.drop
      if (!id) {return}
      event.preventDefault()
      event.stopPropagation()
      drop(id)
    },
  }
}

/** What someone can set next to the title, before or after the task exists. */
type Details = Pick<TaskFields, 'priority' | 'due' | 'assignees'>
type Changes = { [Name in keyof Details]?: Details[Name] | null }

/** One of them. Without "editable" it only shows. */
function Field({ label, icon, text, empty, editable, children }: { label: string; icon?: IconName; text?: ReactNode; empty: string; editable: boolean; children: ReactNode }) {
  const shown = <>{icon && <Icon name={icon} />}{text ?? <span className="hidden">{empty}</span>}</>
  if (!editable) {return text ? <span className="chip">{shown}</span> : null}
  return <Menu className="quiet chip" label={label} title={label} trigger={shown}>{children}</Menu>
}

/** The date, person and priority of a task. Each opens a short list. What is not set is only an icon. */
export function Fields({ task, names, set }: { task: Details & { status?: Status }; names: Array<string>; set?: (changes: Changes) => void }) {
  const due = task.due ? dueDate(task.due) : undefined
  const monday = (8 - inDays(0).getDay()) % 7 || 7
  const days = [{ name: 'Today', date: inDays(0) }, { name: 'Tomorrow', date: inDays(1) }, { name: 'Next Monday', date: inDays(monday) }]
  const editable = Boolean(set)
  return <span className="task-fields">
    <span data-empty={!due} data-late={due?.late && task.status !== 'done'}>
      <Field label="Due date" icon="date" empty="Add a date" editable={editable} text={due && <><span className="hidden">Due </span>{due.label}</>}>
        {days.map(({ name, date }) => <button type="button" key={name} onClick={() => set?.({ due: isoDate(date) })}>
          {name}<small>{date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</small>
        </button>)}
        {/* The menu stays open while a date is typed, and the arrow keys change it. */}
        <label className="menu-date" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>Another day<input type="date" defaultValue={task.due} onChange={event => {
          // While a year is typed, it is 0002 or 0020 for a moment.
          if (event.target.value >= '1000') {set?.({ due: event.target.value })}
        }} /></label>
        {due && <button type="button" onClick={() => set?.({ due: null })}>No date</button>}
      </Field>
    </span>
    <span data-empty={!task.assignees}>
      {!editable && task.assignees ? <Menu className="quiet chip" label="Assigned to" title="Assigned to" trigger={<Badges names={task.assignees} />}>
        <ul className="menu-names">{task.assignees.map(name => <li key={name}><Badge name={name} />{name}</li>)}</ul>
      </Menu> : <Field label="Assigned to" icon={task.assignees ? undefined : 'people'} empty="Assign to someone" editable={editable} text={task.assignees && <Badges names={task.assignees} />}>
        {/* The menu stays open to choose several. */}
        <div className="menu-people" onClick={event => event.stopPropagation()}>{everyone(names, task).map(name => {
          const chosen = task.assignees?.includes(name) ?? false
          return <button type="button" key={name} aria-pressed={chosen}
            onClick={() => set?.({ assignees: chosen ? task.assignees?.filter(other => other !== name) : [...task.assignees ?? [], name] })}>
            <Badge name={name} />{name}{chosen && <Icon name="check" />}
          </button>
        })}</div>
      </Field>}
    </span>
    <span data-empty={!task.priority} data-priority={task.priority}>
      <Field label="Priority" icon="flag" empty="Set a priority" editable={editable} text={task.priority && <><span>{task.priority === 'high' ? 'High' : 'Low'}</span><span className="hidden"> priority</span></>}>
        <button type="button" aria-pressed={task.priority === 'high'} onClick={() => set?.({ priority: 'high' })}>High</button>
        <button type="button" aria-pressed={!task.priority} onClick={() => set?.({ priority: null })}>Normal</button>
        <button type="button" aria-pressed={task.priority === 'low'} onClick={() => set?.({ priority: 'low' })}>Low</button>
      </Field>
    </span>
  </span>
}

export type Draft = Omit<TaskFields, 'status'>

/** Several lines, such as a pasted list, become several tasks. */
function readLines(text: string) {
  return text.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*+•]\s+|\d+[.)]\s+)?(?:\[[ xX/]\]\s*)?/, '').trim()).filter(Boolean)
}

interface AddProps {
  label: string
  /** Returns nothing when the task could not be added. */
  add: (task: Draft) => Promise<string | undefined>
  /** Shows the date, person and priority too. */
  names?: Array<string>
  /** The date it starts with. */
  due?: string
  /** More to choose, below the title. */
  children?: ReactNode
}

/** The field for a new task. Enter adds it and waits for the next one. Going elsewhere adds it too, and Escape does not. */
export function AddForm({ label, add, names, due, children, one = false, close }: AddProps & { one?: boolean; close: () => void }) {
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState<Details>({ due })
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)

  async function save(again: boolean) {
    const text = title.trim()
    setTitle('')
    setDetails({ due })
    if (!text || !again) {close()}
    if (text && !await add({ title: text, ...details })) {
      setTitle(text)
      setDetails(details)
    }
    // The new task pushes the field down, so keep it in view.
    requestAnimationFrame(() => form.current?.scrollIntoView({ block: 'nearest' }))
  }
  const leave = useEffectEvent(() => {void save(false)})
  useEffect(() => {
    const controller = new AbortController()
    // The click that opened this field is still on its way.
    const timer = setTimeout(() => document.addEventListener('click', event => {
      if (form.current && !event.composedPath().includes(form.current)) {leave()}
    }, { signal: controller.signal }))
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [])

  return <form ref={form} className="quick-add-form"
    onSubmit={event => {
      event.preventDefault()
      void save(!one)
    }}
    onBlur={event => {if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {void save(false)}}}>
    <input ref={input} aria-label={label} placeholder={label.includes('subtask') ? 'New subtask' : 'New task'} autoFocus maxLength={maxTitle} autoComplete="off" value={title} onChange={event => setTitle(event.target.value)}
      onKeyDown={event => {
        if (event.key !== 'Escape') {return}
        // Otherwise it also closes the panel this is in.
        event.preventDefault()
        close()
      }}
      onPaste={event => {
        const lines = readLines(event.clipboardData.getData('text'))
        if (one || lines.length < 2) {return}
        event.preventDefault()
        lines[0] = title + lines[0]
        setTitle('')
        void (async () => {
          for (const line of lines) {if (!await add({ title: line, ...details })) {return}}
        })()
      }} />
    {names && <Fields task={details} names={names} set={changes => {
      setDetails(now => ({
        due: changes.due === undefined ? now.due : changes.due ?? undefined,
        assignees: changes.assignees ? changes.assignees.length ? changes.assignees : undefined : now.assignees,
        priority: changes.priority === undefined ? now.priority : changes.priority ?? undefined,
      }))
      // Typing goes on in the field. Choosing people or typing a date may take a while longer.
      if (!changes.assignees && document.activeElement?.tagName === 'BUTTON') {input.current?.focus()}
    }} />}
    {children}
  </form>
}

export function AddButton({ label, children, open }: { label: string; children?: ReactNode; open: () => void }) {
  return <button type="button" className="quiet quick-add" aria-label={label} title={label} onClick={open}><Icon name="plus" />{children}</button>
}

/** A button that turns into the field for a new task. */
export function QuickAdd({ children, ...form }: AddProps & { one?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return open ? <AddForm {...form} close={() => setOpen(false)} /> : <AddButton label={form.label} open={() => setOpen(true)}>{children}</AddButton>
}
