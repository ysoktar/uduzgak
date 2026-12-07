import { describe, expect, it } from 'vitest'

import { createTask, setTaskDescription } from './task'

const task = createTask({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Draft experiment plan',
  now: '2026-09-03T05:20:00.000Z',
})

describe('setTaskDescription', () => {
  it('stores a trimmed description without mutating the original task', () => {
    const updated = setTaskDescription(
      task,
      '  Prepare the camera calibration procedure.  ',
    )

    expect(updated?.description).toBe(
      'Prepare the camera calibration procedure.',
    )
    expect(task).not.toHaveProperty('description')
  })

  it('clears an existing description with null', () => {
    const described = {
      ...task,
      description: 'Prepare the camera calibration procedure.',
    }

    expect(setTaskDescription(described, null)).toEqual(task)
  })

  it('treats a blank description as cleared', () => {
    const described = {
      ...task,
      description: 'Prepare the camera calibration procedure.',
    }

    expect(setTaskDescription(described, '   ')).toEqual(task)
  })
})
