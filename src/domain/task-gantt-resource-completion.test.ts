import { expect, it } from 'vitest'
import { createTask } from './task'

import type { Task } from './task'

import { createTaskGanttResourceDateProjection } from './task-gantt-resource-plan'

function task(id: string, person: string, milestone = false): Task {
  return {
    ...createTask({ id, projectId: 'p1', title: id, now: '2026-10-19T08:00:00.000Z' }),
    startDate: '2026-10-19',
    dueDate: milestone ? '2026-10-19' : '2026-10-20',
    assigneeIds: [person],
    ...(milestone ? { isMilestone: true } : {}),
  }
}

it('TDD 627: an empty resource forecast has no completion date', () => {
  expect(createTaskGanttResourceDateProjection([], [], '2026-10-19').completionDate).toBeNull()
})

it('TDD 628: independent assignments finish on the shared last working day', () => {
  expect(createTaskGanttResourceDateProjection([task('a','p1'), task('b','p2')], [], '2026-10-19').completionDate).toBe('2026-10-20')
})

it('TDD 629: serial assignments finish on the later resource date', () => {
  expect(createTaskGanttResourceDateProjection([task('a','p1'), task('b','p1')], [], '2026-10-19').completionDate).toBe('2026-10-22')
})

it('TDD 630: excluded holidays move the projected completion date', () => {
  expect(createTaskGanttResourceDateProjection([task('a','p1')], [], '2026-10-19', ['2026-10-20']).completionDate).toBe('2026-10-21')
})

it('TDD 631: milestone-only forecast completes on the milestone date', () => {
  expect(createTaskGanttResourceDateProjection([task('m','p1',true)], [], '2026-10-17').completionDate).toBe('2026-10-19')
})
