import { describe, expect, it } from 'vitest'

import { setGoalDescription as domainSetGoalDescription } from './goal'

const setGoalDescription = domainSetGoalDescription

describe('Goal optional description', () => {
  it('sets a trimmed description without mutating the previous Goal', () => {

    const current = { id: 'goal-1', name: 'Ship beta' }
    const next = setGoalDescription(current, '  Reach external users  ')

    expect(next).not.toBe(current)
    expect(current).not.toHaveProperty('description')
    expect(next).toEqual({
      id: 'goal-1',
      name: 'Ship beta',
      description: 'Reach external users',
    })
  })

  it('clears blank or null descriptions by removing the optional field', () => {

    const current = {
      id: 'goal-1',
      name: 'Ship beta',
      description: 'Old description',
    }

    expect(setGoalDescription(current, '   ')).toEqual({
      id: 'goal-1',
      name: 'Ship beta',
    })
    expect(setGoalDescription(current, null)).toEqual({
      id: 'goal-1',
      name: 'Ship beta',
    })
  })
})
