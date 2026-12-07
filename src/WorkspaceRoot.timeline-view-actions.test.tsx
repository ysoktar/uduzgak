/** @vitest-environment jsdom */

import { openTaskActions } from './openTaskDetails.test-helper'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { createWorkspaceCommands } from './application/workspace-commands'
import { createWorkspaceStore } from './application/workspace-store'
import {
  createDefaultViewPreferences,
  updateViewPreferences,
} from './domain/view-preferences'
import type { KeyValueStore } from './persistence/workspace-storage'
import { WorkspaceRoot } from './WorkspaceRoot'

class MemoryStore implements KeyValueStore {
  private readonly values = new Map<string, string>()

  getItem(key: string) {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
}

describe('WorkspaceRoot Timeline view Task details', () => {
  it('keeps Task actions, suppresses List grouping, and restores grouping after switching back', async () => {
    const user = userEvent.setup()
    const store = createWorkspaceStore(new MemoryStore())
    const ids = ['project-1', 'task-beta', 'task-alpha', 'task-low']
    const commands = createWorkspaceCommands(store, {
      nextId: () => ids.shift() ?? 'unexpected-id',
      now: () => '2026-09-06T10:30:00.000Z',
    })
    const project = commands.addProject('Robotics Research')
    const beta = commands.addTask(project.id, 'Beta review')
    const alpha = commands.addTask(project.id, 'Alpha notes')
    const low = commands.addTask(project.id, 'Low-priority cleanup')
    commands.changeTaskPriority(beta.id, 'high')
    commands.changeTaskPriority(low.id, 'low')
    commands.changeTaskDueDate(beta.id, '2026-09-12')
    commands.changeTaskDueDate(alpha.id, '2026-09-08')

    const initialViewPreferences = updateViewPreferences(
      createDefaultViewPreferences(),
      {
        projectView: project.id,
        sort: 'title',
        group: 'priority',
        viewMode: 'timeline',
      },
    )

    render(
      <WorkspaceRoot
        store={store}
        commands={commands}
        initialViewPreferences={initialViewPreferences}
      />,
    )

    const projectHeading = screen.getByRole('heading', {
      name: 'Robotics Research',
    })
    const projectSection = projectHeading.closest<HTMLElement>('section')
    if (!projectSection) {throw new Error('Expected section')}
    const projectView = within(projectSection)

    expect(
      projectView.getByRole('list', { name: 'Task timeline for Robotics Research' }),
    ).toBeTruthy()
    expect(projectView.queryByRole('heading', { name: 'High' })).toBeNull()
    expect(projectView.queryByRole('heading', { name: 'Normal' })).toBeNull()
    expect(projectView.queryByRole('heading', { name: 'Low' })).toBeNull()
    openTaskActions('Alpha notes')
    expect(
      projectView.getByRole('button', { name: 'Duplicate task Alpha notes' }),
    ).toBeTruthy()
    expect(
      projectView.getAllByRole('listitem', { name: /Timeline task details/ }).map(
        (item) => item.getAttribute('aria-label'),
      ),
    ).toEqual([
      'Timeline task details Alpha notes',
      'Timeline task details Beta review',
      'Timeline task details Low-priority cleanup',
    ])

    await user.selectOptions(screen.getByLabelText('Task view'), 'list')

    expect(
      projectView.queryByRole('list', { name: 'Task timeline for Robotics Research' }),
    ).toBeNull()
    expect(projectView.getByRole('heading', { name: 'High' })).toBeTruthy()
    expect(projectView.getByRole('heading', { name: 'Normal' })).toBeTruthy()
    expect(projectView.getByRole('heading', { name: 'Low' })).toBeTruthy()
    expect(
      projectView.queryByRole('listitem', { name: /Timeline task details/ }),
    ).toBeNull()
    expect(ids).toEqual([])
  })
})
