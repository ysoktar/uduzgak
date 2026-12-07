import { describe, expect, it } from 'vitest'

import { createTaskRelationship as domainCreateTaskRelationship } from './task-relationship'

describe('task relationship domain', () => {
  it('creates a directional Blocks relationship', () => {
    expect(
      domainCreateTaskRelationship({
        id: 'relationship-1',
        type: 'blocks',
        sourceTaskId: 'task-2',
        targetTaskId: 'task-1',
        now: '2026-09-04T10:30:00.000Z',
      }),
    ).toEqual({
      id: 'relationship-1',
      type: 'blocks',
      sourceTaskId: 'task-2',
      targetTaskId: 'task-1',
      createdAt: '2026-09-04T10:30:00.000Z',
    })
  })

  it('canonicalizes Related endpoints because the relationship is symmetric', () => {
    expect(
      domainCreateTaskRelationship({
        id: 'relationship-1',
        type: 'related',
        sourceTaskId: 'task-z',
        targetTaskId: 'task-a',
        now: '2026-09-04T10:30:00.000Z',
      }),
    ).toMatchObject({
      sourceTaskId: 'task-a',
      targetTaskId: 'task-z',
    })
  })

  it('rejects self relationships', () => {
    expect(() =>
      domainCreateTaskRelationship({
        id: 'relationship-1',
        type: 'blocks',
        sourceTaskId: 'task-1',
        targetTaskId: 'task-1',
        now: '2026-09-04T10:30:00.000Z',
      }),
    ).toThrow('A task cannot relate to itself')
  })

  it('preserves the supplied creation timestamp', () => {
    expect(
      domainCreateTaskRelationship({
        id: 'relationship-1',
        type: 'related',
        sourceTaskId: 'task-1',
        targetTaskId: 'task-2',
        now: '2026-09-04T10:31:00.000Z',
      })?.createdAt,
    ).toBe('2026-09-04T10:31:00.000Z')
  })
})
