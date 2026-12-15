import { describe, expect, it } from 'vitest'

import { createTaskList as domainCreateTaskList, renameTaskList as domainRenameTaskList } from './task-list'

describe('task list domain', () => {
  it('creates a list with trimmed project id and name', () => {
    expect(
      domainCreateTaskList({
        id: 'list-1',
        projectId: '  project-1  ',
        name: '  Backlog  ',
        now: '2026-09-04T03:10:00.000Z',
      }),
    ).toEqual({
      id: 'list-1',
      projectId: 'project-1',
      name: 'Backlog',
      createdAt: '2026-09-04T03:10:00.000Z',
    })
  })

  it('rejects blank list names and project ids', () => {
    expect(() =>
      domainCreateTaskList({
        id: 'list-1',
        projectId: 'project-1',
        name: '   ',
        now: '2026-09-04T03:10:00.000Z',
      }),
    ).toThrow('List name is required')

    expect(() =>
      domainCreateTaskList({
        id: 'list-1',
        projectId: '   ',
        name: 'Backlog',
        now: '2026-09-04T03:10:00.000Z',
      }),
    ).toThrow('List project is required')
  })

  it('renames a list without mutating the original', () => {
    const list = {
      id: 'list-1',
      projectId: 'project-1',
      name: 'Backlog',
      createdAt: '2026-09-04T03:10:00.000Z',
    }

    const next = domainRenameTaskList(list, '  Sprint 1  ')

    expect(next?.name).toBe('Sprint 1')
    expect(list.name).toBe('Backlog')
  })
})
