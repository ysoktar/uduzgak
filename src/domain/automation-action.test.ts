import { expect, it } from 'vitest'
import { applyAutomationAction, createAutomationExecutionContext } from './automation-action'
import type { AutomationAction } from './automation'
import type { WorkspaceState } from './workspace'

const occurredAt = '2026-09-26T01:00:00.000Z'
const createdAt = '2026-09-26T00:00:00.000Z'

function workspace(): WorkspaceState {
  const task = { projectId: 'a', listId: 'queue', title: 'Task', status: 'todo' as const, priority: 'normal' as const, createdAt }
  return {
    projects: [{ id: 'a', name: 'Alpha', createdAt }, { id: 'b', name: 'Beta', createdAt }],
    lists: [
      { id: 'queue', projectId: 'a', name: 'Queue', createdAt },
      { id: 'ready', projectId: 'a', name: 'Ready', createdAt },
      { id: 'other', projectId: 'b', name: 'Other', createdAt },
    ],
    tasks: [
      { ...task, id: 'parent' },
      { ...task, id: 'child', parentTaskId: 'parent' },
      { ...task, id: 'sibling' },
    ],
  }
}

const context = () => createAutomationExecutionContext({ occurredAt, maxActionApplications: 1 })

it('applies status, priority and list changes immutably and consumes exactly one action budget step', () => {
  const cases: Array<{action: AutomationAction; expected: object}> = [
    { action: { kind: 'status.set', status: 'doing' }, expected: { status: 'doing' } },
    { action: { kind: 'priority.set', priority: 'high' }, expected: { priority: 'high' } },
    { action: { kind: 'list.move', listId: 'ready' }, expected: { listId: 'ready' } },
  ]
  for (const {action, expected} of cases) {
    const current = workspace()
    const initial = context()
    const result = applyAutomationAction(action, current, 'parent', initial)
    expect(result.workspace.tasks[0]).toMatchObject(expected)
    expect(result.workspace.tasks.slice(1)).toEqual(current.tasks.slice(1))
    expect(current).toEqual(workspace())
    expect(result.context).toEqual({ occurredAt, remainingActionApplications: 0 })
    expect(initial.remainingActionApplications).toBe(1)
  }
})

it('moves or archives the complete subtree, leaves siblings unchanged and does not emit activity', () => {
  const current = workspace()
  const moved = applyAutomationAction({ kind: 'project.move', projectId: 'b' }, current, 'parent', context())
  for (const task of moved.workspace.tasks.slice(0, 2)) {
    expect(task.projectId).toBe('b')
    expect(task).not.toHaveProperty('listId')
  }
  const archived = applyAutomationAction({ kind: 'task.archive' }, current, 'parent', context())
  expect(archived.workspace.tasks.slice(0, 2).map(task => task.archivedAt)).toEqual([occurredAt, occurredAt])
  expect(archived.workspace.tasks[2]).toEqual(current.tasks[2])
  expect(moved.workspace.tasks[2]).toEqual(current.tasks[2])
  expect(archived.workspace).not.toHaveProperty('activity')
  expect(current).toEqual(workspace())
})

it('rejects invalid targets and exhausted execution budgets', () => {
  const current = workspace()
  expect(() => applyAutomationAction({kind: 'list.move', listId: 'other'}, current, 'parent', context()))
    .toThrow('Cannot assign a task to a list from another project')
  expect(() => applyAutomationAction({kind: 'project.move', projectId: 'missing'}, current, 'parent', context()))
    .toThrow('Cannot move a task to a missing project')
  expect(() => applyAutomationAction({kind: 'status.set', status: 'doing'}, current, 'missing', context()))
    .toThrow('Automation action target Task is missing')
  const first = applyAutomationAction({kind: 'status.set', status: 'doing'}, current, 'parent', context())
  expect(() => applyAutomationAction({kind: 'status.set', status: 'done'}, first.workspace, 'parent', first.context))
    .toThrow('Automation action application limit reached')
})
