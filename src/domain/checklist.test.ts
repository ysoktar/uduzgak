import { describe, expect, it } from 'vitest'

import { createChecklistItem as domainCreateChecklistItem, renameChecklistItem as domainRenameChecklistItem, setChecklistItemCompleted as domainSetChecklistItemCompleted } from './checklist'

describe('checklist item domain', () => {
  it('creates a trimmed incomplete checklist item', () => {
    expect(
      domainCreateChecklistItem({
        id: 'check-1',
        text: '  Review safety notes  ',
      }),
    ).toEqual({
      id: 'check-1',
      text: 'Review safety notes',
      completed: false,
    })
  })

  it('rejects a blank checklist item', () => {
    expect(() =>
      domainCreateChecklistItem({
        id: 'check-1',
        text: '   ',
      }),
    ).toThrow('Checklist item text is required')
  })

  it('renames a checklist item without mutating the original', () => {
    const item = {
      id: 'check-1',
      text: 'Review safety notes',
      completed: false,
    }

    const next = domainRenameChecklistItem(item, '  Confirm camera mount  ')

    expect(next?.text).toBe('Confirm camera mount')
    expect(item.text).toBe('Review safety notes')
  })

  it('changes completion without mutating the original', () => {
    const item = {
      id: 'check-1',
      text: 'Review safety notes',
      completed: false,
    }

    const next = domainSetChecklistItemCompleted(item, true)

    expect(next?.completed).toBe(true)
    expect(item.completed).toBe(false)
  })
})
