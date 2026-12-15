import { describe, expect, it } from 'vitest'

import { createTask, setTaskList as domainSetTaskList } from './task'

const task = createTask({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Draft experiment plan',
  now: '2026-09-04T03:30:00.000Z',
})

describe('setTaskList', () => {
  it('assigns a trimmed list id without mutating the original', () => {
    const next = domainSetTaskList(task, '  list-1  ')

    expect(next?.listId).toBe('list-1')
    expect(task).not.toHaveProperty('listId')
  })

  it('clears a list assignment with null', () => {
    const listed = { ...task, listId: 'list-1' }

    expect(domainSetTaskList(listed, null)).toEqual(task)
  })
})
