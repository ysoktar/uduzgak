/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { createWorkspaceCommands } from './application/workspace-commands'
import { createWorkspaceStore } from './application/workspace-store'
import type { KeyValueStore } from './persistence/workspace-storage'
import { WorkspaceRoot } from './WorkspaceRoot'
import type { TaskStatus } from './domain/task'

class MemoryStore implements KeyValueStore {
  private readonly data = new Map<string, string>()
  getItem(key: string) { return this.data.get(key) ?? null }
  setItem(key: string, value: string) { this.data.set(key, value) }
}

async function fixture(initialStatus: TaskStatus = 'todo') {
  const user = userEvent.setup()
  const store = createWorkspaceStore(new MemoryStore())
  let sequence = 0
  const commands = createWorkspaceCommands(store, {
    nextId: () => `quick-${++sequence}`,
    now: () => '2026-10-26T12:00:00.000Z',
  })
  const project = commands.addProject('Quick Board')
  const task = commands.addTask(project.id, 'Alpha notes')
  if (initialStatus !== 'todo') {commands.changeTaskStatus(task.id, initialStatus)}
  render(<WorkspaceRoot store={store} commands={commands} />)
  await user.selectOptions(screen.getByLabelText('Task view'), 'board')
  return { user, store, task }
}

it('TDD 522: Board To do task advances to Doing using a button', async () => {
  const { user, store, task } = await fixture()
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to Doing' }))
  expect(store.getState().tasks.find(t => t.id === task.id)?.status).toBe('doing')
})

it('TDD 523: Board Doing task advances to Done', async () => {
  const { user, store, task } = await fixture('doing')
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to Done' }))
  expect(store.getState().tasks.find(t => t.id === task.id)?.status).toBe('done')
})

it('TDD 524: Done tasks do not show an advance button', async () => {
  await fixture('done')
  expect(screen.queryByRole('button', { name: 'Move Alpha notes to Done' })).toBeNull()
})

it('TDD 525: Doing tasks can move back to To do', async () => {
  const { user, store, task } = await fixture('doing')
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to To do' }))
  expect(store.getState().tasks.find(t => t.id === task.id)?.status).toBe('todo')
})

it('TDD 526: To do tasks do not show a backward Board action', async () => {
  await fixture()
  expect(screen.queryByRole('button', { name: 'Move Alpha notes to To do' })).toBeNull()
})
