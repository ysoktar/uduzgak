/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react'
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

it('TDD 552: Board Undo advertises which prior status it restores', async () => {
  const { user } = await fixture()
  await user.click(screen.getByRole('button', { name: 'Move Alpha notes to Doing' }))
  const undo = screen.getByRole('button', { name: 'Undo Board status change' })
  expect(undo.getAttribute('title')).toContain('To do')
})

it('TDD 553: Board provides non-drag keyboard status guidance', async () => {
  await fixture()
  expect(screen.getByText('Use status buttons or the status selector to move tasks without dragging.')).toBeTruthy()
})

it('TDD 554: Board status announcements are atomic', async () => {
  await fixture()
  expect(screen.getByRole('status', { name: 'Board drag result' }).getAttribute('aria-atomic')).toBe('true')
})

it('TDD 555: Board drop targets reference the keyboard alternative help', async () => {
  await fixture()
  const target = screen.getByLabelText('Drop task into Doing')
  const hint = document.getElementById(target.getAttribute('aria-describedby') ?? '')
  expect(hint?.textContent).toContain('Use status buttons')
})

it('TDD 556: Board keyboard guidance disappears when switching to List', async () => {
  const { user } = await fixture()
  await user.selectOptions(screen.getByLabelText('Task view'), 'list')
  expect(screen.queryByText('Use status buttons or the status selector to move tasks without dragging.')).toBeNull()
})
