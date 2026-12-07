import { describe, expect, it } from 'vitest'

import { createGoalTarget as domainCreateGoalTarget } from './goal'

const createGoalTarget = domainCreateGoalTarget

describe('Goal measurable target type', () => {
  it('stores a manual numeric target type', () => {

    expect(
      createGoalTarget({
        id: 'goal-manual',
        name: 'Revenue',
        targetType: 'manual',
      }),
    ).toMatchObject({
      id: 'goal-manual',
      name: 'Revenue',
      targetType: 'manual',
    })
  })

  it('stores a linked-Task target type before linkage is introduced', () => {

    expect(
      createGoalTarget({
        id: 'goal-linked',
        name: 'Launch checklist',
        description: 'Complete linked Tasks',
        targetType: 'linkedTasks',
      }),
    ).toEqual({
      id: 'goal-linked',
      name: 'Launch checklist',
      description: 'Complete linked Tasks',
      targetType: 'linkedTasks',
    })
  })

  it('rejects an unsupported target type', () => {

    expect(() =>
      createGoalTarget({
        id: 'goal-invalid',
        name: 'Invalid',
        // @ts-expect-error Verify rejection of unsupported runtime input.
        targetType: 'percent',
      }),
    ).toThrow('Goal target type is invalid')
  })
})
