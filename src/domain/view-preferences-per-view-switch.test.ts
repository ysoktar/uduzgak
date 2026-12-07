import { describe, expect, it } from 'vitest'

import { createDefaultViewPreferences, switchTaskViewMode as domainSwitchTaskViewMode, updateTaskViewFilterSort, updateViewPreferences } from './view-preferences'
import type { ViewPreferences } from './view-preferences'

describe('Task view filter/sort switching', () => {
  it('snapshots the outgoing view, inherits unseen targets, and restores known views', () => {
    const switchTaskViewMode = domainSwitchTaskViewMode

    const list = updateTaskViewFilterSort(
      updateViewPreferences(
        createDefaultViewPreferences(),
        {
          projectView: 'project-1',
          group: 'status',
        },
      ),
      {
        query: 'camera',
        status: 'todo',
        priority: 'normal',
        dueDate: 'all',
        sort: 'title',
      },
    )

    const boardInherited = switchTaskViewMode(list, 'board')
    expect(boardInherited?.viewMode).toBe('board')
    expect(boardInherited?.query).toBe('camera')
    expect(boardInherited?.sort).toBe('title')
    expect(boardInherited?.projectView).toBe('project-1')
    expect(boardInherited?.group).toBe('status')

    const board = updateTaskViewFilterSort(
      boardInherited as ViewPreferences,
      {
        query: 'review',
        status: 'doing',
        priority: 'high',
        dueDate: 'withDueDate',
        sort: 'priority',
      },
    )
    const restoredList = switchTaskViewMode(board, 'list')

    expect(restoredList).toMatchObject({
      viewMode: 'list',
      query: 'camera',
      status: 'todo',
      priority: 'normal',
      dueDate: 'all',
      sort: 'title',
      projectView: 'project-1',
      group: 'status',
    })

    const restoredBoard = switchTaskViewMode(
      restoredList as ViewPreferences,
      'board',
    )
    expect(restoredBoard).toMatchObject({
      viewMode: 'board',
      query: 'review',
      status: 'doing',
      priority: 'high',
      dueDate: 'withDueDate',
      sort: 'priority',
      projectView: 'project-1',
      group: 'status',
    })

    expect(list).not.toHaveProperty('filterSortByView')
  })
})
