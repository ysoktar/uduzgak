import { expect, it } from 'vitest'
import { createTask } from './task'
import { createTaskViewProjection } from './task-view-projections'

function task(id: string, dueDate?: string) {
  const result = createTask({ id, projectId: 'project', title: id, now: '2026-10-19T08:00:00.000Z' })
  if (dueDate) {result.dueDate = dueDate}
  return result
}

const tasks = [task('second'), task('first', '2026-10-20')]

it('only projects the chosen mode while preserving its display order and headings', () => {
  const list = createTaskViewProjection('list', tasks, [], 'none')
  if (list.mode !== 'list') {throw new Error('Missing List projection')}
  expect(list.entries).toEqual(tasks.map(task => ({ type: 'task', task })))
  const board = createTaskViewProjection('board', tasks, [], 'none')
  if (board.mode !== 'board') {throw new Error('Missing Board projection')}
  expect(board.columns).toEqual([
    { key: 'todo', label: 'To do', tasks },
    { key: 'doing', label: 'Doing', tasks: [] },
    { key: 'done', label: 'Done', tasks: [] },
  ])
  const calendar = createTaskViewProjection('calendar', tasks, [], 'none')
  if (calendar.mode !== 'calendar') {throw new Error('Missing Calendar projection')}
  expect(calendar.entries).toEqual([
    { type: 'calendar-section', key: '2026-10-20', label: '2026-10-20' },
    { type: 'task', task: tasks[1] },
    { type: 'calendar-section', key: 'undated', label: 'No due date' },
    { type: 'task', task: tasks[0] },
  ])
  const gantt = createTaskViewProjection('gantt', tasks, [], 'none')
  if (gantt.mode !== 'gantt') {throw new Error('Missing Gantt projection')}
  expect(gantt.entries).toEqual(list.entries)
})

it('returns matching summary and detail ordering for Timeline and Table', () => {
  const timeline = createTaskViewProjection('timeline', tasks, [], 'none')
  if (timeline.mode !== 'timeline') {throw new Error('Missing Timeline projection')}
  expect(timeline.items.map(item => item.task.id)).toEqual(['first', 'second'])
  expect(timeline.entries).toEqual(timeline.items.map(item => ({ type: 'task', task: item.task })))
  const table = createTaskViewProjection('table', tasks, [], 'none')
  if (table.mode !== 'table') {throw new Error('Missing Table projection')}
  expect(table.rows.map(row => [row.taskId, row.list])).toEqual([['second', 'No list'], ['first', 'No list']])
  expect(table.entries).toEqual(tasks.map(task => ({ type: 'task', task })))
})
