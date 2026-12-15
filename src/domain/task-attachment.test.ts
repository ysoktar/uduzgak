import { describe, expect, it } from 'vitest'

import { addTaskAttachment, createTask, deleteTaskAttachment } from './task'

function task() {
  return createTask({
    id: 'task-1',
    projectId: 'project-1',
    title: 'Attach file',
    now: '2026-09-16T08:00:00.000Z',
  })
}

describe('Task attachment metadata', () => {
  it('adds and deletes immutable attachment metadata', () => {

    const source = task()
    const attached = addTaskAttachment(source, {
      id: ' attachment-1 ',
      name: ' report.pdf ',
      sizeBytes: 0,
      mediaType: ' application/pdf ',
      now: '2026-09-16T09:00:00.000Z',
    })

    expect(attached.attachments).toEqual([
      {
        id: 'attachment-1',
        name: 'report.pdf',
        sizeBytes: 0,
        mediaType: 'application/pdf',
        addedAt: '2026-09-16T09:00:00.000Z',
      },
    ])
    expect(source).not.toHaveProperty('attachments')

    const withoutAttachment = deleteTaskAttachment(
      attached,
      'attachment-1',
    )
    expect(withoutAttachment).not.toHaveProperty('attachments')
    expect(attached.attachments).toHaveLength(1)
  })

  it('rejects invalid metadata and duplicate attachment IDs', () => {

    const source = task()

    expect(() =>
      addTaskAttachment(source, {
        id: '   ',
        name: 'report.pdf',
        sizeBytes: 1,
        now: '2026-09-16T09:00:00.000Z',
      }),
    ).toThrow('Task attachment ID is required')

    expect(() =>
      addTaskAttachment(source, {
        id: 'attachment-1',
        name: '   ',
        sizeBytes: 1,
        now: '2026-09-16T09:00:00.000Z',
      }),
    ).toThrow('Task attachment name is required')

    for (const sizeBytes of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        addTaskAttachment(source, {
          id: 'attachment-invalid',
          name: 'report.pdf',
          sizeBytes,
          now: '2026-09-16T09:00:00.000Z',
        }),
      ).toThrow('Task attachment size must be a non-negative integer')
    }

    expect(() =>
      addTaskAttachment(source, {
        id: 'attachment-1',
        name: 'report.pdf',
        sizeBytes: 1,
        now: 'not-an-instant',
      }),
    ).toThrow('Task attachment timestamp must be an ISO instant')

    const attached = addTaskAttachment(source, {
      id: 'attachment-1',
      name: 'report.pdf',
      sizeBytes: 1,
      mediaType: '   ',
      now: '2026-09-16T09:00:00.000Z',
    })
    expect(attached.attachments?.[0]).not.toHaveProperty('mediaType')

    expect(() =>
      addTaskAttachment(attached, {
        id: 'attachment-1',
        name: 'other.pdf',
        sizeBytes: 2,
        now: '2026-09-16T10:00:00.000Z',
      }),
    ).toThrow('Task attachment ID must be unique')

    expect(() =>
      deleteTaskAttachment(attached, 'missing'),
    ).toThrow('Task attachment does not exist')
  })
})
