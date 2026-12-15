import { describe, expect, it } from 'vitest'

import { createTask, setTaskStartDate } from './task'

const task = createTask({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Draft experiment plan',
  now: '2026-09-11T09:00:00.000Z',
})

describe('setTaskStartDate', () => {
  it('sets a normalized calendar start date without mutating the original task', () => {
    const updated = setTaskStartDate(task, '  2026-09-14  ')

    expect(updated?.startDate).toBe('2026-09-14')
    expect(task).not.toHaveProperty('startDate')
  })

  it('clears an existing start date', () => {
    const taskWithStartDate = { ...task, startDate: '2026-09-14' }
    const updated = setTaskStartDate(taskWithStartDate, null)

    expect(updated).toEqual(task)
  })

  it('rejects an invalid calendar date', () => {
    expect(() => setTaskStartDate(task, '2026-02-31')).toThrow(
      'Task start date must use YYYY-MM-DD',
    )
  })
})
