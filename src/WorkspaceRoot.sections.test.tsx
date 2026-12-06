/** @vitest-environment jsdom */
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { createWorkspaceCommands } from './application/workspace-commands'
import { createWorkspaceStore } from './application/workspace-store'
import { WorkspaceRoot } from './WorkspaceRoot'

it('exposes named navigation with real local targets for task and workspace sections', () => {
  const values = new Map<string, string>()
  const store = createWorkspaceStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {values.set(key, value)},
  })
  let id = 0
  const commands = createWorkspaceCommands(store, {
    nextId: () => String(++id),
    now: () => '2026-10-26T00:00:00.000Z',
  })
  render(<WorkspaceRoot store={store} commands={commands} />)
  const nav = within(screen.getByRole('navigation', { name: 'Workspace sections' }))
  for (const [name, target] of [
    ['Tasks', 'workspace-content'],
    ['Dashboard', 'workspace-dashboard'],
    ['Knowledge', 'workspace-knowledge'],
    ['Goals', 'workspace-goals'],
    ['Automations', 'workspace-automations'],
  ]) {
    expect(nav.getByRole('link', { name }).getAttribute('href')).toBe(`#${target}`)
    expect(document.getElementById(target)).toBeTruthy()
  }
  expect(nav.queryByRole('link', { name: 'Data & sync' })).toBeNull()
})
