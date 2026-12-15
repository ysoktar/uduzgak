import { describe, expect, it } from 'vitest'

import { TASK_RELATIONSHIP_TYPES, isTaskRelationshipType } from './task-relationship'

describe('task relationship runtime types', () => {
  it('exposes the supported relationship types and rejects unknown values', () => {
    const registry = TASK_RELATIONSHIP_TYPES
    const guard = isTaskRelationshipType

    expect(registry).toEqual([
      'blocks',
      'related',
      'duplicates',
      'references',
    ])
    expect(guard('blocks')).toBe(true)
    expect(guard('related')).toBe(true)
    expect(guard('duplicates')).toBe(true)
    expect(guard('references')).toBe(true)
    expect(guard('unsupported')).toBe(false)
  })
})
