import { expect, it } from 'vitest'
import { createTask } from './task'

import type { Task } from './task'

import type { TaskRelationship } from './task-relationship'
import { createTaskGanttResourcePlan } from './task-gantt-resource-plan'

function task(id: string, people: Array<string>, start = '2026-10-19', end = '2026-10-20', milestone = false): Task {
  const result: Task = {
    ...createTask({ id, projectId: 'p-1', title: id, now: '2026-10-19T08:00:00.000Z' }),
    startDate: start, dueDate: end, assigneeIds: people,
  }
  if (milestone) {result.isMilestone = true}
  return result
}
function blocks(id: string, sourceTaskId: string, targetTaskId: string): TaskRelationship {
  return { id, type: 'blocks', sourceTaskId, targetTaskId, createdAt: '2026-10-19T08:00:00.000Z' }
}

it('shared assignees occupy successive slots, recording wait and waiting task IDs', () => {
  const plan = createTaskGanttResourcePlan([task('a', ['p1']), task('b', ['p1'])], [])
  expect(plan.rows.map(row => [row.taskId, row.earliestStart, row.earliestFinish, row.resourceWaitDays]))
    .toEqual([['a', 0, 2, 0], ['b', 2, 4, 2]])
  expect(plan.waitingTaskIds).toEqual(['b'])
})

it('independent assignees run concurrently without contention', () => {
  const plan = createTaskGanttResourcePlan([task('a', ['p1']), task('b', ['p2'])], [])
  expect(plan.rows.map(row => [row.earliestStart, row.resourceWaitDays])).toEqual([[0, 0], [0, 0]])
  expect(plan.waitingTaskIds).toEqual([])
})

it('dependency-only waiting is not resource contention', () => {
  const plan = createTaskGanttResourcePlan([task('a', ['p1']), task('b', ['p2'])], [blocks('r1', 'a', 'b')])
  expect(plan.rows.map(row => row.earliestStart)).toEqual([0, 2])
  expect(plan.rows[1].resourceWaitDays).toBe(0)
  expect(plan.waitingTaskIds).toEqual([])
})

it('milestones do not consume capacity or create waiting tasks', () => {
  const plan = createTaskGanttResourcePlan([task('m', ['p1'], '2026-10-19', '2026-10-19', true), task('a', ['p1'])], [])
  expect(plan.rows.map(row => [row.earliestStart, row.earliestFinish, row.resourceWaitDays])).toEqual([[0, 0, 0], [0, 2, 0]])
  expect(plan.waitingTaskIds).toEqual([])
})

it('unassigned tasks do not block assigned resources', () => {
  const rows = createTaskGanttResourcePlan([task('a', []), task('b', ['p1']), task('c', ['p1'])], []).rows
  expect(rows.map(row => row.earliestStart)).toEqual([0, 0, 2])
})

it('holidays and workweek determine each resource occupancy length', () => {
  const before = [task('a', ['p1'], '2026-10-19', '2026-10-21'), task('b', ['p1'])]
  const rows = createTaskGanttResourcePlan(before, [], ['2026-10-20']).rows
  expect(rows.map(row => [row.earliestStart, row.earliestFinish])).toEqual([[0, 2], [2, 3]])
  expect(before[0].dueDate).toBe('2026-10-21')
})

it('multi-person task waits for its latest available assignee', () => {
  const rows=createTaskGanttResourcePlan([task('a',['p1']),task('b',['p2']),task('c',['p1','p2'])],[]).rows
  expect(rows[2].resourceWaitDays).toBe(2)
  expect(rows[2].earliestStart).toBe(2)
})

it('resource-wait identifiers preserve the source Task order', () => {
  const plan=createTaskGanttResourcePlan([task('a',['p1']),task('b',['p1']),task('c',['p1'])],[])
  expect(plan.waitingTaskIds).toEqual(['b','c'])
})

it('unscheduled tasks remain outside the derived resource plan', () => {
  const rows = createTaskGanttResourcePlan([task('a',['p1']),{...task('b',['p1']),dueDate:undefined}],[]).rows
  expect(rows.map(row=>row.taskId)).toEqual(['a'])
})

it('duplicate assignee identifiers do not reserve extra time', () => {
  const rows = createTaskGanttResourcePlan([task('a',['p1','p1']),task('b',['p1'])],[]).rows
  expect(rows.map(row=>[row.earliestStart,row.earliestFinish])).toEqual([[0,2],[2,4]])
  expect(rows[0].assigneeIds).toEqual(['p1'])
})

it('dependency cycles are rejected rather than silently scheduled', () => {
  expect(()=>createTaskGanttResourcePlan([task('a',['p1']),task('b',['p2'])],[blocks('r1','a','b'),blocks('r2','b','a')])).toThrow('Gantt dependency cycle')
})

it('resource projection does not mutate its inputs', () => {
  const tasks=[task('a',['p1']),task('b',['p1'])]
  const relationships=[blocks('r1','a','b')]
  const before=JSON.stringify({tasks,relationships})
  createTaskGanttResourcePlan(tasks,relationships)
  expect(JSON.stringify({tasks,relationships})).toBe(before)
})
