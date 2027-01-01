import { Fragment, useEffect, useRef, useState } from 'react'
import { maxNote, maxTitle, readTitle } from '../shared/task-list.mjs'
import type { Task, TaskEdit } from '../shared/task-list.mjs'
import { change, read } from './api'
import type { Node, People } from './api'
import { Calendar } from './Calendar'
import { useLive, useStored } from './hooks'
import { Icon } from './icons'
import { parentOf } from './paths'
import { AddButton, AddForm, Badge, columns, dragSource, dropTarget, everyone, Fields, QuickAdd, Tags } from './tasks'
import type { Edit, TaskViewProps } from './tasks'
import { Dialog, Menu, Notice } from './ui'
import { useWorkspace } from './workspace'

interface RowProps extends TaskViewProps { task: Task }
interface ListProps extends TaskViewProps { tasks: Array<Task> }

function Check({ task, editable, edit }: Pick<RowProps, 'task' | 'editable' | 'edit'>) {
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

function TaskRow({ task, above, below, editable, edit, open, names, next }: RowProps & { above?: Task; below?: Task; next: () => void }) {
  const [editing, setEditing] = useState(false)
  // The new title shows while it is being saved.
  const [saving, setSaving] = useState<string>()
  const [cancelled, setCancelled] = useState(false)
  return <li data-status={task.status} {...dragSource(task, editable && !editing)}
    {...(editable ? dropTarget(id => {void edit({ id, before: task.id })}) : {})}>
    <Check task={task} editable={editable} edit={edit} />
    <div className="task-body">
      {editing ? <TitleField task={task} edit={edit} next={next} close={(title, kept = false) => {
        setSaving(title)
        setCancelled(kept)
        setEditing(false)
      }} /> : <button type="button" className="task-title" autoFocus={cancelled} title={editable ? 'Change the title' : undefined}
        onClick={() => {if (editable) {setEditing(true)} else {open(task)}}}><span>{saving ?? task.title}</span></button>}
      <span className="task-note" data-empty={!task.note}>{(editable || task.note) && <button type="button" className="quiet chip" title="Note" onClick={() => open(task)}>
        <Icon name="note" /><span className="hidden">{task.note ? 'Open the note' : 'Add a note'}</span>
      </button>}</span>
      <Fields task={task} names={names} set={editable ? changes => {void edit({ id: task.id, changes })} : undefined} />
    </div>
    {editable && <Menu label={'Actions for ' + task.title}>
      <button type="button" onClick={() => open(task)}>Open</button>
      {columns.map(({ status, name }) => status !== task.status &&
        <button type="button" key={status} onClick={() => {void edit({ id: task.id, changes: { status } })}}>Mark as {name.toLowerCase()}</button>)}
      {above && <button type="button" onClick={() => {void edit({ id: task.id, before: above.id })}}>Move up</button>}
      {below && <button type="button" onClick={() => {void edit({ id: below.id, before: task.id })}}>Move down</button>}
      <button type="button" className="danger" onClick={() => {void edit({ id: task.id, remove: true })}}>Delete</button>
    </Menu>}
  </li>
}

function TaskList({ tasks, ...row }: ListProps) {
  const { editable, edit, keyOf, names } = row
  const remaining = tasks.filter(task => task.status !== 'done')
  const done = tasks.filter(task => task.status === 'done')
  /** The task above which someone is typing a new one, or the end of the list. */
  const [adding, setAdding] = useState<number | 'end'>()
  const form = { label: 'Add a task', names, close: () => setAdding(undefined) }
  return <>
    <section aria-label="To do">
      {remaining.length > 0 && <ul className="tasks">{remaining.map((task, index) => <Fragment key={keyOf(task)}>
        {adding === keyOf(task) && <li><AddForm {...form} add={added => edit({ add: { ...added, status: 'todo' }, before: task.id })} /></li>}
        <TaskRow task={task} above={remaining[index - 1]} below={remaining[index + 1]} {...row}
          next={() => setAdding(remaining[index + 1] ? keyOf(remaining[index + 1]) : 'end')} />
      </Fragment>)}</ul>}
      {editable && (adding === 'end' ? <AddForm {...form} add={added => edit({ add: { ...added, status: 'todo' } })} />
        : <AddButton label="Add a task" open={() => setAdding('end')}>Add task</AddButton>)}
    </section>
    {done.length > 0 && <details className="done" open={remaining.length === 0 || done.length < 6}>
      <summary>Done <span className="count">{done.length}</span></summary>
      <ul className="tasks">{done.map((task, index) =>
        <TaskRow key={keyOf(task)} task={task} above={done[index - 1]} below={done[index + 1]} {...row} next={() => undefined} />)}</ul>
    </details>}
  </>
}

function Board({ tasks, editable, edit, open, names, keyOf }: ListProps) {
  return <div className="board">{columns.map(({ status, name }) => {
    const cards = tasks.filter(task => task.status === status)
    return <section key={status} aria-label={name} {...(editable ? dropTarget(id => {void edit({ id, changes: { status } })}) : {})}>
      <h2>{name} <span className="count">{cards.length}</span></h2>
      <ul>{cards.map(task => <li key={keyOf(task)} {...dragSource(task, editable)}>
        <button type="button" className="card" onClick={() => open(task)}>{task.title}<Tags task={task} /></button>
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
function TaskDialog({ task, names, editable, edit, close }: Omit<RowProps, 'open' | 'keyOf'> & { close: () => void }) {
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
  return <Dialog title="Task" close={close} side>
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
        </div>
        <fieldset className="assignees">
          <legend>Assigned to</legend>
          {everyone(names, task).map(name => <label key={name} className="check">
            <input type="checkbox" name="assignees" value={name} defaultChecked={task.assignees?.includes(name)} onChange={() => {void save()}} /><Badge name={name} />{name}
          </label>)}
        </fieldset>
        <label>Note<textarea name="note" rows={8} maxLength={maxNote} defaultValue={task.note} /></label>
      </fieldset>
      {editable && <div className="actions">
        <button type="button" className="danger" onClick={() => {
          close()
          void edit({ id: task.id, remove: true })
        }}>Delete</button>
        <small>Changes save themselves</small>
      </div>}
    </form>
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

/** Sends one change after the other, because a change of the title also changes the ID that the next one needs. */
function useEdits(node: Node, set: (tasks: Array<Task>) => void) {
  const { perform, notify } = useWorkspace()
  const [keys] = useState(() => new TaskKeys())
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  async function send(body: TaskEdit) {
    let changed: string | undefined
    let undo: TaskEdit | undefined
    await perform(async () => {
      if (body.remove) {
        const { tasks } = await read('list', node.path)
        const at = tasks.findIndex(({ id }) => id === body.id)
        if (at >= 0) {
          const { id: _, ...task } = tasks[at]
          undo = { add: task, before: tasks[at + 1]?.id }
        }
      }
      const answer = await change('list', node.path, body)
      if (body.changes && body.id && answer.id && answer.id !== body.id) {keys.rename(body.id, answer.id)}
      set(answer.tasks)
      changed = answer.id ?? body.id
    })
    if (changed && undo?.add) {
      const again = undo
      notify('Deleted “' + undo.add.title + '”.', async () => {
        const answer = await change('list', node.path, again)
        set(answer.tasks)
        return answer
      })
    }
    return changed
  }
  const edit: Edit = body => {
    const [key, before] = [body.id, body.before].map(id => id ? keys.of(id) : undefined)
    const sent = queue.current.then(() => send({
      ...body, ...(key && { id: keys.idOf(key) ?? body.id }), ...(before && { before: keys.idOf(before) ?? body.before }),
    }))
    queue.current = sent.catch(() => undefined)
    return sent
  }
  return { edit, keyOf: ({ id }: Task) => keys.of(id) }
}

export function ListView({ node }: { node: Node }) {
  const { data: tasks, error, set } = useLive(async () => (await read('list', node.path)).tasks, 3)
  const [stored, setView] = useStored('uduzgak.view.' + node.path)
  const view = views.find(({ id }) => id === stored)?.id ?? 'list'
  const [filter, setFilter] = useState('')
  const [opened, setOpened] = useState<Task>()
  const names = useNames(node)
  const { edit: send, keyOf } = useEdits(node, set)
  const editable = node.access === 'edit'
  if (!tasks) {return error ? <Notice alert>{error}</Notice> : null}

  const edit: Edit = body => {
    // A new task that does not match would seem to vanish.
    if (body.add) {setFilter('')}
    return send(body)
  }
  const found = tasks.filter(task => matches(task, filter))
  const shown = { tasks: found, editable, edit, open: setOpened, names, keyOf }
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
    {!tasks.length && !editable && view === 'list' && <p className="empty">No tasks yet.</p>}
    {tasks.length > 0 && !found.length && <p className="empty" role="status">No tasks match “{filter}”.</p>}
    {view === 'list' && <TaskList {...shown} />}
    {view === 'board' && <Board {...shown} />}
    {view === 'calendar' && <Calendar {...shown} />}
    {opened && <TaskDialog task={opened} names={names} editable={editable} edit={edit} close={() => setOpened(undefined)} />}
  </div>
}
