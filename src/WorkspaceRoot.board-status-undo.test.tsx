/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { createWorkspaceCommands } from './application/workspace-commands'
import { createWorkspaceStore } from './application/workspace-store'
import type { KeyValueStore } from './persistence/workspace-storage'
import type { TaskStatus } from './domain/task'
import { WorkspaceRoot } from './WorkspaceRoot'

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
    nextId: () => `direct-${++sequence}`,
    now: () => '2026-10-26T12:00:00.000Z',
  })
  const project = commands.addProject('Direct Board')
  const task = commands.addTask(project.id, 'Alpha notes')
  if (initialStatus !== 'todo') {commands.changeTaskStatus(task.id, initialStatus)}
  render(<WorkspaceRoot store={store} commands={commands} />)
  await user.selectOptions(screen.getByLabelText('Task view'), 'board')
  return { user, store, task }
}

it('TDD 537: undo restores To do after quick advance', async () => {
  const { user, store, task } = await fixture()
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to Doing' }))
  await user.click(screen.getByRole('button', { name: 'Undo Board status change' }))
  expect(store.getState().tasks.find(t => t.id === task.id)?.status).toBe('todo')
})

it('TDD 538: undo restores To do after direct Done transition', async () => {
  const { user, store, task } = await fixture()
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes directly to Done' }))
  await user.click(screen.getByRole('button', { name: 'Undo Board status change' }))
  expect(store.getState().tasks.find(t => t.id === task.id)?.status).toBe('todo')
})

it('TDD 539: undo restores To do after a Board drop', async () => {
  const { user, store, task } = await fixture()
  const transfer = { getData: (_kind: string) => task.id, setData: (_kind: string, _id: string) => {} }
  fireEvent.drop(screen.getByLabelText('Drop task into Done'), { dataTransfer: transfer })
  await user.click(screen.getByRole('button', { name: 'Undo Board status change' }))
  expect(store.getState().tasks.find(t => t.id === task.id)?.status).toBe('todo')
})

it('TDD 540: Undo is available only once for the last transition', async () => {
  const { user } = await fixture()
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to Doing' }))
  await user.click(screen.getByRole('button', { name: 'Undo Board status change' }))
  expect(screen.queryByRole('button', { name: 'Undo Board status change' })).toBeNull()
})

it('TDD 541: Undo announces the restored To do status', async () => {
  const { user } = await fixture()
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to Doing' }))
  await user.click(screen.getByRole('button', { name: 'Undo Board status change' }))
  expect(screen.getByRole('status', { name: 'Board drag result' }).textContent).toContain('Restored Alpha notes to To do')
})
