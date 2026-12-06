import { describe, expect, it } from 'vitest'

import { createDefaultViewPreferences, updateViewPreferences, getTaskGroup } from './view-preferences'

describe('view preference task grouping', () => {
  it('defaults to no grouping and updates grouping without mutating the previous preferences', () => {
    const current = createDefaultViewPreferences()

    expect(getTaskGroup(current)).toBe('none')

    const next = updateViewPreferences(current, {
      group: 'priority',
    })

    expect(getTaskGroup(next)).toBe('priority')
    expect(current).toEqual(createDefaultViewPreferences())
  })
})
