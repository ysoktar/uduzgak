import { describe, expect, it } from 'vitest'

import { applyTaskFilterSet, deleteTaskFilterSet, getTaskFilterSets, getTaskGroup, saveTaskFilterSet, updateViewPreferences } from './view-preferences'
import type { ViewPreferences } from './view-preferences'

describe('saved Task filter sets in view preferences', () => {
  it('saves or updates a named filter snapshot, applies it without changing view state, and deletes it immutably', () => {
    const current: ViewPreferences = {
      projectView: 'project-source',
      query: 'camera',
      status: 'doing',
      priority: 'high',
      dueDate: 'withDueDate',
      sort: 'title',
      group: 'status',
    }

    const saved = saveTaskFilterSet(current, '  Lab review  ')

    expect(getTaskFilterSets(saved)).toEqual([
      {
        name: 'Lab review',
        query: 'camera',
        status: 'doing',
        priority: 'high',
        dueDate: 'withDueDate',
      },
    ])
    expect(current).toEqual({
      projectView: 'project-source',
      query: 'camera',
      status: 'doing',
      priority: 'high',
      dueDate: 'withDueDate',
      sort: 'title',
      group: 'status',
    })

    const changed = updateViewPreferences(saved, {
      projectView: 'project-target',
      query: '',
      status: 'all',
      priority: 'low',
      dueDate: 'all',
      sort: 'priority',
      group: 'list',
    })
    const applied = applyTaskFilterSet(changed, 'Lab review')

    expect(applied).toEqual({
      ...changed,
      query: 'camera',
      status: 'doing',
      priority: 'high',
      dueDate: 'withDueDate',
    })
    expect(applied.projectView).toBe('project-target')
    expect(applied.sort).toBe('priority')
    expect(getTaskGroup(applied)).toBe('list')

    const updated = saveTaskFilterSet(
      updateViewPreferences(applied, {
        query: 'sensor',
        status: 'done',
        priority: 'normal',
        dueDate: 'withoutDueDate',
      }),
      'Lab review',
    )
    expect(getTaskFilterSets(updated)).toEqual([
      {
        name: 'Lab review',
        query: 'sensor',
        status: 'done',
        priority: 'normal',
        dueDate: 'withoutDueDate',
      },
    ])

    const deleted = deleteTaskFilterSet(updated, 'Lab review')
    expect(getTaskFilterSets(deleted)).toEqual([])
    expect(getTaskFilterSets(updated)).toHaveLength(1)
  })
})
