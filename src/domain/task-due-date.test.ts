import { describe, expect, it } from 'vitest'

import { createTask, setTaskDueDate } from './task'

const task = createTask({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Draft experiment plan',
  now: '2026-09-03T05:00:00.000Z',
})

describe('setTaskDueDate', () => {
  it('sets a normalized calendar due date without mutating the original task', () => {
    const updated = setTaskDueDate(task, '  2026-09-12  ')

    expect(updated?.dueDate).toBe('2026-09-12')
    expect(task).not.toHaveProperty('dueDate')
  })

  it('clears an existing due date', () => {
    const taskWithDueDate = { ...task, dueDate: '2026-09-12' }
    const updated = setTaskDueDate(taskWithDueDate, null)

    expect(updated).toEqual(task)
  })

  it('rejects an invalid calendar date', () => {
    expect(() => setTaskDueDate(task, '2026-02-31')).toThrow(
      'Task due date must use YYYY-MM-DD',
    )
  })
})
