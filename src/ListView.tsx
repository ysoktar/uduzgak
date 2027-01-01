import { useEffect, useRef, useState } from 'react'
import { maxNote, maxTitle } from '../shared/task-list.mjs'
import type { List, NewTask, Task, TaskEdit } from '../shared/task-list.mjs'
import { change, read } from './api'
import type { Node, People } from './api'
import { Calendar } from './Calendar'
import { useLive, useStored } from './hooks'
import { Icon } from './icons'
import { parentOf } from './paths'
import { Check, TaskList } from './TaskList'
import { Badge, columns, dragSource, dropTarget, everyone, progressOf, QuickAdd, Tags } from './tasks'
import type { Edit, TaskViewProps } from './tasks'
import { Dialog, Notice } from './ui'
import { useWorkspace } from './workspace'

interface ListProps extends TaskViewProps { tasks: Array<Task> }

/** Subtasks are part of their card. */
function Board({ tasks, sections, editable, edit, open, names, keyOf, subtasksOf }: ListProps) {
  return <div className="board">{columns.map(({ status, name }) => {
    const cards = tasks.filter(task => !task.parent && task.status === status)
    return <section key={status} aria-label={name} {...(editable ? dropTarget(id => {void edit({ id, changes: { status } })}) : {})}>
      <h2>{name} <span className="count">{cards.length}</span></h2>
      <ul>{cards.map(task => <li key={keyOf(task)} {...dragSource(task, editable)}>
        <button type="button" className="card" onClick={() => open(task)}>{task.title}<Tags task={task} progress={progressOf(subtasksOf(task))} section={sections.find(({ id }) => id === task.section)?.name} /></button>
      </li>)}</ul>
      {editable && <QuickAdd label={'Add to ' + name} names={names} add={task => edit({ add: { ...task, status } })}>Add task</QuickAdd>}
    </section>
  })}</div>
}

/** You and everyone in the folder. */
function useNames(node: Node) {
  const { me } = useWorkspace()
  const [people, setPeople] = useState<People>()
  useEffect(() => {
    void read('people', parentOf(node.path)).then(setPeople, () => undefined)
  }, [node.path])
  const members = people ? [people.owner, ...people.members.flatMap(member => member.access === 'none' ? [] : [member.username])] : []
  return [...new Set([me, ...members])]
}

function readForm(data: FormData) {
  const text = (name: string) => String(data.get(name)).trim()
  return {
    title: text('title').replaceAll(/\s+/g, ' '), status: columns.find(({ status }) => status === text('status'))?.status,
    priority: (['high', 'low'] as const).find(priority => priority === text('priority')) ?? null,
    assignees: data.getAll('assignees').map(String), due: text('due') || null, note: String(data.get('note')).trimEnd(),
  }
}

/** Everything about one task. Each field saves itself when you leave it. */
function TaskDialog({ task, parent, names, sections, editable, edit, open, keyOf, subtasksOf, close }: TaskViewProps & { task: Task; parent?: Task; close: () => void }) {
  const subtasks = subtasksOf(task)
  const form = useRef<HTMLFormElement>(null)
  const saved = useRef<ReturnType<typeof readForm>>(undefined)
  useEffect(() => {if (form.current) {saved.current ??= readForm(new FormData(form.current))}}, [])
  async function save() {
    if (!form.current || !saved.current) {return}
    const fields = readForm(new FormData(form.current))
    const before = saved.current
    fields.title ||= before.title
    const last = new Map<string, unknown>(Object.entries(before))
    const changes = Object.fromEntries(Object.entries(fields).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(last.get(name))))
    if (!Object.keys(changes).length) {return}
    saved.current = fields
    // The next time it tries again.
    if (!await edit({ id: task.id, changes })) {saved.current = before}
  }
  return <Dialog title={parent ? 'Subtask' : 'Task'} close={close} side>
    {parent && <p className="part-of">Part of <button type="button" className="link" onClick={() => open(parent)}>{parent.title}</button></p>}
    <form ref={form} onBlur={() => {void save()}} onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <fieldset disabled={!editable}>
        <label>Title<input name="title" maxLength={maxTitle} defaultValue={task.title} autoComplete="off" /></label>
        <div className="fields">
          <label>Status<select name="status" defaultValue={task.status} onChange={() => {void save()}}>
            {columns.map(({ status, name }) => <option key={status} value={status}>{name}</option>)}
          </select></label>
          <label>Priority<select name="priority" defaultValue={task.priority ?? ''} onChange={() => {void save()}}>
            <option value="high">High</option><option value="">Normal</option><option value="low">Low</option>
          </select></label>
          <label>Due<input type="date" name="due" defaultValue={task.due} /></label>
          {!parent && sections.length > 0 && <label>Section<select defaultValue={task.section ?? ''} onChange={event => {void edit({ id: task.id, section: event.target.value || null })}}>
            <option value="">None</option>{sections.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>}
        </div>
        <fieldset className="assignees">
          <legend>Assigned to</legend>
          {everyone(names, task).map(name => <label key={name} className="check">
            <input type="checkbox" name="assignees" value={name} defaultChecked={task.assignees?.includes(name)} onChange={() => {void save()}} /><Badge name={name} />{name}
          </label>)}
        </fieldset>
        <label>Note<textarea name="note" rows={8} maxLength={maxNote} defaultValue={task.note} /></label>
      </fieldset>
    </form>
    {!parent && (editable || subtasks.length > 0) && <section className="subtasks" aria-labelledby="subtasks-title">
      <h3 id="subtasks-title">Subtasks <span className="count">{progressOf(subtasks)}</span></h3>
      <ul>{subtasks.map(subtask => <li key={keyOf(subtask)} data-status={subtask.status}>
        <Check task={subtask} editable={editable} edit={edit} />
        <button type="button" className="task-title" onClick={() => open(subtask)}><span>{subtask.title}</span></button>
      </li>)}</ul>
      {editable && <QuickAdd label="Add a subtask" add={added => edit({ add: { ...added, status: 'todo' }, parent: task.id })}>Add subtask</QuickAdd>}
    </section>}
    {editable && <div className="actions">
      <button type="button" className="danger" onClick={() => {
        close()
        void edit({ id: task.id, remove: true })
      }}>Delete</button>
      <small>Changes save themselves</small>
    </div>}
  </Dialog>
}

const views = [{ id: 'list', name: 'List' }, { id: 'board', name: 'Board' }, { id: 'calendar', name: 'Calendar' }] as const

/** Matches every word, in the title, the note or a tag as it is written in the file. */
function matches(task: Task, filter: string) {
  const text = [task.title, task.note, task.priority && '!' + task.priority, ...task.assignees?.map(name => '@' + name) ?? [], task.due].join(' ').toLowerCase()
  return filter.toLowerCase().split(/\s+/).every(word => text.includes(word))
}

/** The ID of a task contains its title. These numbers stay the same when it changes, so its field and its menus stay open. */
class TaskKeys {
  private keys = new Map<string, number>()
  private last = 0
  of(id: string) {
    const key = this.keys.get(id) ?? ++this.last
    this.keys.set(id, key)
    return key
  }
  /** The present ID. */
  idOf(key: number) {return [...this.keys].find(([, other]) => other === key)?.[0]}
  rename(from: string, to: string) {
    const key = this.of(from)
    this.keys.delete(from)
    this.keys.set(to, key)
  }
}

/** A task with everything below it, and where it is, so that deleting it can be undone. */
function rescue(tasks: Array<Task>, id?: string): TaskEdit | undefined {
  const task = tasks.find(other => other.id === id)
  if (!task) {return undefined}
  const withSubtasks = ({ id: own, parent: _, section: __, ...fields }: Task): NewTask =>
    ({ ...fields, subtasks: tasks.flatMap(other => other.parent === own ? [withSubtasks(other)] : []) })
  const siblings = tasks.filter(({ parent, section }) => parent === task.parent && section === task.section)
  const next = siblings[siblings.indexOf(task) + 1]?.id
  return { add: withSubtasks(task), ...next ? { before: next } : task.parent ? { parent: task.parent } : { section: task.section ?? null } }
}

/** Sends one change after the other, because a change of the title also changes the ID that the next one needs. */
function useEdits(node: Node, set: (list: List) => void) {
  const { perform, notify } = useWorkspace()
  const [keys] = useState(() => new TaskKeys())
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  async function apply(body: TaskEdit) {
    const { id, ...list } = await change('list', node.path, body)
    if (body.changes && body.id && id && id !== body.id) {keys.rename(body.id, id)}
    set(list)
    return id ?? body.id ?? ''
  }
  async function send(body: TaskEdit) {
    let changed: string | undefined
    let undo: TaskEdit | undefined
    await perform(async () => {
      if (body.remove) {undo = rescue((await read('list', node.path)).tasks, body.id)}
      changed = await apply(body)
    })
    const again = undo
    if (changed !== undefined && again?.add) {
      notify('Deleted “' + again.add.title + '”.', async () => {
        await apply(again)
        return {}
      })
    }
    return changed
  }
  const edit: Edit = body => {
    const [id, before, parent] = [body.id, body.before, body.parent].map(known => known ? keys.of(known) : undefined)
    const sent = queue.current.then(() => send({
      ...body, ...(id && { id: keys.idOf(id) ?? body.id }), ...(before && { before: keys.idOf(before) ?? body.before }),
      ...(parent && { parent: keys.idOf(parent) ?? body.parent }),
    }))
    queue.current = sent.catch(() => undefined)
    return sent
  }
  return { edit, keyOf: ({ id }: Task) => keys.of(id) }
}

/** What matches, with the tasks around it and the subtasks in it. */
function inContext(tasks: Array<Task>, found: Array<Task>) {
  const shown = new Set(found.map(({ id }) => id))
  // Parents come before their subtasks in the file.
  for (const { id, parent } of tasks) {if (parent && shown.has(parent)) {shown.add(id)}}
  for (const { id, parent } of tasks.toReversed()) {if (parent && shown.has(id)) {shown.add(parent)}}
  return tasks.filter(({ id }) => shown.has(id))
}

export function ListView({ node }: { node: Node }) {
  const { data: list, error, set } = useLive(() => read('list', node.path), 3)
  const [stored, setView] = useStored('uduzgak.view.' + node.path)
  const view = views.find(({ id }) => id === stored)?.id ?? 'list'
  const [filter, setFilter] = useState('')
  const [opened, setOpened] = useState<{ key: number; task: Task }>()
  const names = useNames(node)
  const { edit: send, keyOf } = useEdits(node, set)
  const editable = node.access === 'edit'
  if (!list) {return error ? <Notice alert>{error}</Notice> : null}
  const { tasks, sections } = list

  const edit: Edit = body => {
    // A new task that does not match would seem to vanish.
    if (body.add) {setFilter('')}
    return send(body)
  }
  const found = tasks.filter(task => matches(task, filter))
  const subtasksOf = (task: Task) => tasks.filter(({ parent }) => parent === task.id)
  const shown = { tasks: found, sections, editable, edit, open: (task: Task) => setOpened({ key: keyOf(task), task }), names, keyOf, subtasksOf }
  // Its title, and with it the ID, may have changed since it was opened.
  const current = opened && (tasks.find(task => keyOf(task) === opened.key) ?? opened.task)
  return <div className="list" data-view={view}>
    {error && <Notice alert>{error}</Notice>}
    <div className="toolbar">
      <fieldset className="switch">
        <legend className="hidden">View</legend>
        {views.map(({ id, name }) => <label key={id}>
          <input type="radio" name="view" checked={view === id} onChange={() => setView(id)} />{name}
        </label>)}
      </fieldset>
      {tasks.length > 0 && <label className="search">
        <Icon name="search" />
        <input type="search" value={filter} placeholder="Filter" aria-label="Filter tasks" title="Words, @name, !high or a date" onChange={event => setFilter(event.target.value)} />
      </label>}
    </div>
    {!tasks.length && !sections.length && !editable && view === 'list' && <p className="empty">No tasks yet.</p>}
    {tasks.length > 0 && !found.length && <p className="empty" role="status">No tasks match “{filter}”.</p>}
    {view === 'list' && <TaskList {...shown} path={node.path} filtered={filter.trim() !== ''} tasks={inContext(tasks, found)} />}
    {view === 'board' && <Board {...shown} />}
    {view === 'calendar' && <Calendar {...shown} />}
    {opened && current && <TaskDialog key={opened.key} {...shown} task={current} parent={tasks.find(({ id }) => id === current.parent)} close={() => setOpened(undefined)} />}
  </div>
}
