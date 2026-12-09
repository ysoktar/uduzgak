import { describe, expect, it } from 'vitest'

import { createCustomField as domainCreateCustomField, normalizeCustomFieldValue as domainNormalizeCustomFieldValue, renameCustomField as domainRenameCustomField } from './custom-field'

describe('custom field domain', () => {
  it.each(['text', 'number', 'checkbox'] as const)(
    'creates a trimmed %s custom field definition',
    (type) => {
      expect(
        domainCreateCustomField({
          id: `field-${type}`,
          name: '  Experiment value  ',
          type,
          now: '2026-09-04T09:10:00.000Z',
        }),
      ).toEqual({
        id: `field-${type}`,
        name: 'Experiment value',
        type,
        createdAt: '2026-09-04T09:10:00.000Z',
      })
    },
  )

  it('rejects a blank custom field name', () => {
    expect(() =>
      domainCreateCustomField({
        id: 'field-1',
        name: '   ',
        type: 'text',
        now: '2026-09-04T09:10:00.000Z',
      }),
    ).toThrow('Custom field name is required')
  })

  it('renames a definition without changing its type', () => {
    const field = {
      id: 'field-1',
      name: 'Notes',
      type: 'text' as const,
      createdAt: '2026-09-04T09:10:00.000Z',
    }

    const next = domainRenameCustomField(field, '  Findings  ')

    expect(next?.name).toBe('Findings')
    expect(next?.type).toBe('text')
    expect(field.name).toBe('Notes')
  })

  it('validates values against the field type', () => {
    expect(domainNormalizeCustomFieldValue('text', '  hello  ')).toBe(
      'hello',
    )
    expect(domainNormalizeCustomFieldValue('number', 3.5)).toBe(3.5)
    expect(domainNormalizeCustomFieldValue('checkbox', true)).toBe(true)

    expect(() =>
      domainNormalizeCustomFieldValue('number', '3.5'),
    ).toThrow('Custom field value does not match field type')
  })
})
