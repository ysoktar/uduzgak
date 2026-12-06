import { expect, it } from 'vitest'
import { createAutomation } from '../domain/automation'
import { createProject } from '../domain/project'
import { createTask } from '../domain/task'
import { createWorkspaceStore } from '../application/workspace-store'
import { saveWorkspace, loadWorkspace } from '../persistence/workspace-storage'
import { commitReviewedTaskChanges } from './commit-reviewed-task-changes'

it('TDD 977: an automation archiving a Task blocks subsequent reviewed edits atomically', () => {
  const now = '2026-11-02T11:00:00.000Z'
  const project = createProject({ id: 'project', name: 'Project', now })
  const task = createTask({ id: 'task', projectId: project.id, title: 'Draft', now })
  const automation = createAutomation({
    id: 'auto', name: 'Archive', enabled: true,
    trigger: { kind: 'task.statusChanged' }, conditions: [],
    actions: [{ kind: 'task.archive' }],
  })
  const data = new Map<string, string>()
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
  saveWorkspace(storage, { projects: [project], tasks: [task], automations: [automation] })
  const store = createWorkspaceStore(storage)
  const original = store.getState()
  expect(() => commitReviewedTaskChanges(store, [
    { taskId: 'task', field: 'status', before: 'todo', after: 'doing' },
    { taskId: 'task', field: 'title', before: 'Draft', after: 'Remote' },
  ], now)).toThrow('Unknown or archived reviewed Task')
  expect(store.getState()).toBe(original)
  expect(loadWorkspace(storage)).toEqual(original)
})
