import { expect, it } from 'vitest'
import { createTask } from './task'

import type { Task } from './task'

import { createTaskGanttResourceDateProjection } from './task-gantt-resource-plan'

function task(id: string, people: Array<string>, start = '2026-10-19', end = '2026-10-20', milestone = false): Task {
  const result: Task = {
    ...createTask({ id, projectId: 'p-1', title: id, now: '2026-10-19T08:00:00.000Z' }),
    startDate: start, dueDate: end, assigneeIds: people,
  }
  if (milestone) {result.isMilestone = true}
  return result
}

it('same-person tasks have successive dates and a later completion date', () => {
  const projection = createTaskGanttResourceDateProjection([task('a', ['p1']), task('b', ['p1'])], [], '2026-10-19')
  expect(projection.rows.map(row => [row.startDate, row.finishDate])).toEqual([
    ['2026-10-19', '2026-10-20'], ['2026-10-21', '2026-10-22'],
  ])
  expect(projection.completionDate).toBe('2026-10-22')
})

it('independent assignments share a working date range', () => {
  const projection = createTaskGanttResourceDateProjection([task('a', ['p1']), task('b', ['p2'])], [], '2026-10-19')
  expect(projection.rows.map(row => row.startDate)).toEqual(['2026-10-19', '2026-10-19'])
  expect(projection.completionDate).toBe('2026-10-20')
})

it('excluded holidays move the finish date and expand the calendar window', () => {
  const projection = createTaskGanttResourceDateProjection([task('a', ['p1'])], [], '2026-10-19', ['2026-10-20'])
  expect(projection.rows[0].startDate).toBe('2026-10-19')
  expect(projection.rows[0].finishDate).toBe('2026-10-21')
  expect(projection.completionDate).toBe('2026-10-21')
  expect(projection.calendarWindow).toEqual({ startDate: '2026-10-19', finishDate: '2026-10-21', calendarDays: 3 })
})

it('empty forecasts have neither a completion date nor a calendar window', () => {
  const projection = createTaskGanttResourceDateProjection([], [], '2026-10-19')
  expect(projection.completionDate).toBeNull()
  expect(projection.calendarWindow).toBeNull()
})

it('a milestone-only forecast starting on a weekend occupies one working date', () => {
  const projection = createTaskGanttResourceDateProjection([task('m', ['p1'], '2026-10-19', '2026-10-19', true)], [], '2026-10-17')
  expect(projection.completionDate).toBe('2026-10-19')
  expect(projection.calendarWindow).toEqual({ startDate: '2026-10-19', finishDate: '2026-10-19', calendarDays: 1 })
})

it('zero-day milestones project to a single working date', () => {
  const rows=createTaskGanttResourceDateProjection([task('m',['p1'],'2026-10-19','2026-10-19',true)],[],'2026-10-19').rows
  expect(rows[0]).toEqual({taskId:'m',startDate:'2026-10-19',finishDate:'2026-10-19',isMilestone:true})
})

it('invalid projection anchors are rejected', () => {
  expect(()=>createTaskGanttResourceDateProjection([task('a',['p1'])],[],'2026-02-30')).toThrow('Invalid Gantt anchor date')
})

it('one ordinary two-day task produces two calendar days', () => {
  expect(createTaskGanttResourceDateProjection([task('a',['p1'])], [], '2026-10-19').calendarWindow).toEqual({ startDate: '2026-10-19', finishDate: '2026-10-20', calendarDays: 2 })
})

it('serialized assignment forecast includes weekend in calendar span', () => {
  expect(createTaskGanttResourceDateProjection([task('a',['p1']), task('b',['p1'])], [], '2026-10-22').calendarWindow).toEqual({ startDate: '2026-10-22', finishDate: '2026-10-27', calendarDays: 6 })
})
