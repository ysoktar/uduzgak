import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { List, Task } from '../shared/task-list.mjs'
import { splitName } from '../shared/file-kinds.mjs'
import { ownerOf, read } from './api'
import type { Node } from './api'
import { createEdits, readNames } from './edits'
import { inDays, isoDate } from './format'
import { usePolling, useStored } from './hooks'
import { Icon } from './icons'
import { matches, TaskDialog } from './ListView'
import { hrefOf } from './paths'
import { TaskRow } from './TaskList'
import { AddButton, AddForm } from './tasks'
import type { Edit, TaskViewProps } from './tasks'
import { flatten, trailTo, useWorkspace } from './workspace'

interface Loaded extends List { edit: Edit; keyOf: (task: Task) => number; names: Array<string> }
/** A list with what it holds, where it is, and whether only you can open it. */
interface Source { node: Node; place: string; own: boolean; list: Loaded }
interface Entry { task: Task; source: Source }

/** Every list you can open. A list is only read again after it changed. */
function useLists() {
  const { me, root, perform, notify } = useWorkspace()
  const [lists, setLists] = useState<Record<string, Loaded>>({})
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState<Array<string>>([])
  const known = useRef(new Map<string, { modified: number; changes: number }>())
  const nodes = flatten(root).filter(node => node.kind === 'list' && !node.problem)

  async function readOne(node: Node) {
    const before = known.current.get(node.path)
    if (before?.modified === node.modified) {return}
    const state = { modified: node.modified, changes: before?.changes ?? 0 }
    known.current.set(node.path, state)
    const { changes } = state
    function show(list: List) {
      setLists(now => {
        const tools = now[node.path] ?? { ...createEdits(node.path, next => {
          // A change wins over an answer that was already on its way.
          const latest = known.current.get(node.path)
          if (latest) {latest.changes++}
          show(next)
        }, { perform, notify }), names: [me] }
        return { ...now, [node.path]: { ...tools, tasks: list.tasks, sections: list.sections } }
      })
    }
    try {
      const list = await read('list', node.path)
      if (known.current.get(node.path) === state && state.changes === changes) {show(list)}
      if (!before) {
        const names = await readNames(node, me)
        setLists(now => ({ ...now, [node.path]: { ...now[node.path], names } }))
      }
      setFailed(now => now.filter(path => path !== node.path))
    } catch {
      known.current.delete(node.path)
      setFailed(now => now.includes(node.path) ? now : [...now, node.path])
    }
  }
  async function load() {
    const waiting = [...nodes]
    // A few at a time, so a slow server does not hold up the others.
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let node = waiting.shift(); node; node = waiting.shift()) {await readOne(node)}
    }))
    setReady(true)
  }
  usePolling(load, 5, 'tree')
  const changed = useEffectEvent(() => {void load()})
  useEffect(() => {
    const timer = setTimeout(changed)
    return () => clearTimeout(timer)
  }, [root])

  const sources = nodes.flatMap((node): Array<Source> => {
    if (!Object.hasOwn(lists, node.path)) {return []}
    const trail = trailTo(root, node.path).slice(1)
    return [{
      node, list: lists[node.path], place: [...trail.slice(0, -1).map(({ name }) => name), splitName(node.name).stem].join('/'),
      own: ownerOf(node.path) === me && !trail.some(({ id, sharedWith }) => id !== undefined || sharedWith),
    }]
  })
  return { sources, ready, failed: nodes.filter(({ path }) => failed.includes(path)) }
}

/** Assigned to you, or nobody's in a list that only you can open. A subtask without a date is part of its task. */
function isMine(task: Task, own: boolean, me: string) {
  return task.assignees ? task.assignees.includes(me) : own && (!task.parent || task.due !== undefined)
}

const rank = { high: 0, normal: 1, low: 2 }

function compare({ task: a }: Entry, { task: b }: Entry) {
  return (a.due ?? '').localeCompare(b.due ?? '') || rank[a.priority ?? 'normal'] - rank[b.priority ?? 'normal'] ||
    Number(b.status === 'doing') - Number(a.status === 'doing')
}

function groupsOf(entries: Array<Entry>) {
  const [today, week] = [0, 7].map(days => isoDate(inDays(days)))
  const has = (check: (due: string) => boolean) => entries.filter(({ task }) => task.due !== undefined && check(task.due))
  return [
    { name: 'Late', entries: has(due => due < today) },
    { name: 'Today', entries: has(due => due === today), due: today, addable: true },
    { name: 'Next 7 days', entries: has(due => due > today && due <= week) },
    { name: 'Later', entries: has(due => due > week) },
    { name: 'No date', entries: entries.filter(({ task }) => !task.due), addable: true },
  ]
}

function toolsOf({ node, list }: Source, open: TaskViewProps['open']): TaskViewProps {
  return {
    editable: node.access === 'edit', edit: list.edit, open, keyOf: list.keyOf, names: list.names, sections: list.sections,
    subtasksOf: task => list.tasks.filter(({ parent }) => parent === task.id),
  }
}

function Row({ task, source, open }: Entry & { open: (task: Task) => void }) {
  const { home } = useWorkspace()
  const { node, place, list } = source
  const parent = list.tasks.find(({ id }) => id === task.parent)
  return <TaskRow {...toolsOf(source, open)} task={task} tasks={list.tasks} depth={0} next={() => undefined} setSpot={() => undefined} isFolded={() => true} fold={() => undefined}
    place={<small className="task-place"><a href={hrefOf(node.path, home)} title="Open the list">{place}</a>{parent && <span> · part of {parent.title}</span>}</small>} />
}

/** A field for a new task, which goes into the list next to it. */
function Add({ label, due, sources }: { label: string; due?: string; sources: Array<Source> }) {
  const { me } = useWorkspace()
  const [stored, setStored] = useStored('uduzgak.tasks-to.' + me)
  const [open, setOpen] = useState(false)
  const target = sources.find(({ node }) => node.path === stored) ?? sources.find(({ own }) => own) ?? sources[0]
  if (!open) {return <AddButton label={label} open={() => setOpen(true)}>Add task</AddButton>}
  return <AddForm label={label} names={target.list.names} due={due} close={() => setOpen(false)}
    // Without a person it would not show here.
    add={task => target.list.edit({ add: { ...task, status: 'todo', assignees: task.assignees ?? (target.own ? undefined : [me]) } })}>
    <label className="add-to">in <select aria-label="List for the new task" value={target.node.path} onChange={event => setStored(event.target.value)}>
      {sources.map(({ node, place }) => <option key={node.path} value={node.path}>{place}</option>)}
    </select></label>
  </AddForm>
}

/** What you have to do, from every list. The tasks stay in their lists. */
export function MyTasksView() {
  const { me } = useWorkspace()
  const { sources, ready, failed } = useLists()
  const [filter, setFilter] = useState('')
  const [opened, setOpened] = useState<{ path: string; key: number; task: Task }>()
  const mine = sources.flatMap(source => source.list.tasks.flatMap(task => isMine(task, source.own, me) ? [{ task, source }] : []))
  const found = mine.filter(({ task, source }) => matches(task, filter, source.place))
  const remaining = found.filter(({ task }) => task.status !== 'done').toSorted(compare)
  const done = found.filter(({ task }) => task.status === 'done')
  const editable = sources.filter(({ node }) => node.access === 'edit')
  const filtered = filter.trim() !== ''
  const source = opened && sources.find(({ node }) => node.path === opened.path)
  // Its title, and with it the ID, may have changed since it was opened.
  const current = opened && (source?.list.tasks.find(task => source.list.keyOf(task) === opened.key) ?? opened.task)
  const openFrom = ({ node, list }: Source) => (task: Task) => setOpened({ path: node.path, key: list.keyOf(task), task })
  const row = ({ task, source: from }: Entry) => <Row key={from.node.path + '/' + from.list.keyOf(task)} task={task} source={from} open={openFrom(from)} />

  if (!ready && !mine.length) {return <p role="status">Looking through your lists…</p>}
  return <div className="list my-tasks">
    <p className="hint">Tasks that are assigned to you, and everything in lists only you can open.</p>
    {mine.length > 0 && <div className="toolbar"><label className="search">
      <Icon name="search" />
      <input type="search" value={filter} placeholder="Filter" aria-label="Filter tasks" title="Words, a list, !high or a date" onChange={event => setFilter(event.target.value)} />
    </label></div>}
    {failed.length > 0 && <p className="hint" role="status">Not included, because they do not open right now: {failed.map(({ name }) => name).join(', ')}</p>}
    {filtered && !found.length && <p className="empty" role="status">No tasks match “{filter}”.</p>}
    {ready && !filtered && !remaining.length && <p className="empty" role="status">{editable.length ? 'Nothing left to do.' : 'No tasks yet. They show here once someone assigns one to you, or when you make a list.'}</p>}
    {groupsOf(remaining).map(({ name, entries, due, addable }) => (entries.length > 0 || (addable && !filtered && editable.length > 0)) && <section key={name} aria-label={name}>
      <h2 data-late={name === 'Late'}>{name} {entries.length > 0 && <span className="count">{entries.length}</span>}</h2>
      {entries.length > 0 && <ul className="tasks">{entries.map(row)}</ul>}
      {addable && !filtered && editable.length > 0 && <Add label={due ? 'Add a task for today' : 'Add a task without a date'} due={due} sources={editable} />}
    </section>)}
    {done.length > 0 && <details className="done" open={filtered}>
      <summary>Done <span className="count">{done.length}</span></summary>
      <ul className="tasks">{done.map(row)}</ul>
    </details>}
    {opened && source && current && <TaskDialog key={opened.path + opened.key} {...toolsOf(source, openFrom(source))} task={current}
      parent={source.list.tasks.find(({ id }) => id === current.parent)} close={() => setOpened(undefined)} />}
  </div>
}
