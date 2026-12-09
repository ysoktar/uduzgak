import { describe, expect, it } from 'vitest'

import { createTask, moveTaskToProject } from './task'

const task = createTask({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Draft experiment plan',
  now: '2026-09-03T16:10:00.000Z',
})

describe('moveTaskToProject', () => {
  it('moves a task to a trimmed project id without mutating the original', () => {
    const moved = moveTaskToProject(task, '  project-2  ')

    expect(moved?.projectId).toBe('project-2')
    expect(task.projectId).toBe('project-1')
  })

  it('rejects a blank target project id', () => {
    expect(() => moveTaskToProject(task, '   ')).toThrow(
      'Task project is required',
    )
  })
})
