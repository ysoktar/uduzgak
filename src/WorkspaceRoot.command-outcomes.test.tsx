/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { createWorkspaceCommands } from './application/workspace-commands'
import { createWorkspaceStore } from './application/workspace-store'
import { WorkspaceRoot } from './WorkspaceRoot'

function fixture() {
  const data = new Map<string, string>()
  let rejectWrites = false
  let id = 0
  const store = createWorkspaceStore({
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      if (rejectWrites) {throw new Error('Storage unavailable')}
      data.set(key, value)
    },
  })
  const commands = createWorkspaceCommands(store, {
    nextId: () => String(++id),
    now: () => '2026-10-26T00:00:00.000Z',
  })
  const project = commands.addProject('Project')
  const task = commands.addTask(project.id, 'Original')
  render(<WorkspaceRoot store={store} commands={commands} />)
  return { store, task, setFailure: (failure: boolean) => {rejectWrites = failure} }
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name, exact: true }))
}

function input(name: string, value: string) {
  const element = screen.getByLabelText(name)
  fireEvent.change(element, { target: { value } })
  return element
}

it('retains Task and Project drafts on rejection and accepts a deliberate retry', () => {
  const { store, task, setFailure } = fixture()
  setFailure(true)
  input('Title for Original', 'Changed')
  input('Description for Original', 'Pending notes')
  input('Task view', 'table')
  input('Task view', 'list')
  const title = screen.getByLabelText('Title for Original')
  expect(title).toHaveProperty('value', 'Changed')
  click('Save title for Original')
  expect(title).toHaveProperty('value', 'Changed')
  expect(store.getState().tasks.find(item => item.id === task.id)?.title).toBe('Original')
  expect(screen.getByRole('alert').textContent).toContain('Storage unavailable')

  const project = input('Project name', 'Second project')
  click('Add project')
  expect(project).toHaveProperty('value', 'Second project')
  expect(store.getState().projects).toHaveLength(1)

  setFailure(false)
  click('Save title for Original')
  click('Add project')
  expect(store.getState().tasks.find(item => item.id === task.id)?.title).toBe('Changed')
  expect(screen.getByLabelText('Description for Changed')).toHaveProperty('value', 'Pending notes')
  click('Save description for Changed')
  expect(store.getState().tasks.find(item => item.id === task.id)?.description).toBe('Pending notes')
  expect(store.getState().projects.map(item => item.name)).toEqual(['Project', 'Second project'])
  expect(project).toHaveProperty('value', '')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('retains visible bulk selection until a successful commit', () => {
  const { store, setFailure } = fixture()
  fireEvent.click(screen.getByLabelText('Select all visible tasks'))
  input('Bulk status', 'done')
  setFailure(true)
  click('Apply bulk status')
  expect(store.getState().tasks[0].status).toBe('todo')
  expect(screen.getByLabelText('Select all visible tasks')).toHaveProperty('checked', true)
  expect(screen.getByRole('alert').textContent).toContain('Storage unavailable')
  setFailure(false)
  click('Apply bulk status')
  expect(store.getState().tasks[0].status).toBe('done')
  expect(screen.getByLabelText('Select all visible tasks')).toHaveProperty('checked', false)
  expect(screen.queryByRole('alert')).toBeNull()
})
