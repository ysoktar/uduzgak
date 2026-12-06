import { expect, it } from 'vitest'
import { createAutomation } from './automation'
import { matchesAutomationCondition, matchesAutomationConditions } from './automation-condition'
import type { AutomationCondition } from './automation'
import type { WorkspaceState } from './workspace'

const createdAt = '2026-09-26T00:00:00.000Z'
const workspace: WorkspaceState = {
  projects: [
    { id: 'inbox', name: 'Inbox', createdAt },
    { id: 'other', name: 'Other', createdAt },
  ],
  tags: [
    { id: 'urgent', name: 'Urgent', createdAt },
    { id: 'review', name: 'Review', createdAt },
  ],
  tasks: [
    { id: 'dated', projectId: 'inbox', title: 'Triage', status: 'doing', priority: 'high',
      dueDate: '2026-10-03', tagIds: ['urgent'], createdAt },
    { id: 'undated', projectId: 'inbox', title: 'Backlog', status: 'todo', priority: 'normal', createdAt },
  ],
}

it('matches each supported condition against the target task', () => {
  const cases: Array<[AutomationCondition, string, boolean]> = [
    [{ kind: 'project', projectId: 'inbox' }, 'dated', true],
    [{ kind: 'project', projectId: 'other' }, 'dated', false],
    [{ kind: 'project', projectId: 'inbox' }, 'missing', false],
    [{ kind: 'status', status: 'doing' }, 'dated', true],
    [{ kind: 'status', status: 'done' }, 'dated', false],
    [{ kind: 'priority', priority: 'high' }, 'dated', true],
    [{ kind: 'priority', priority: 'low' }, 'dated', false],
    [{ kind: 'dueDate.present', present: true }, 'dated', true],
    [{ kind: 'dueDate.present', present: true }, 'undated', false],
    [{ kind: 'dueDate.present', present: false }, 'undated', true],
    [{ kind: 'dueDate.present', present: false }, 'dated', false],
    [{ kind: 'tag', tagId: 'urgent' }, 'dated', true],
    [{ kind: 'tag', tagId: 'review' }, 'dated', false],
  ]
  for (const [condition, taskId, expected] of cases) {
    expect(matchesAutomationCondition(condition, workspace, taskId), JSON.stringify([condition, taskId])).toBe(expected)
  }
})

it('requires all conditions on one existing task without mutating the snapshot', () => {
  const before = structuredClone(workspace)
  const automation = createAutomation({
    id: 'all', name: 'All conditions', enabled: true, trigger: { kind: 'task.statusChanged' },
    conditions: [
      { kind: 'project', projectId: 'inbox' },
      { kind: 'status', status: 'doing' },
      { kind: 'priority', priority: 'high' },
      { kind: 'dueDate.present', present: true },
      { kind: 'tag', tagId: 'urgent' },
    ],
  })
  expect(matchesAutomationConditions(automation, workspace, 'dated')).toBe(true)
  expect(matchesAutomationConditions({ ...automation, conditions: [
    { kind: 'project', projectId: 'inbox' }, { kind: 'tag', tagId: 'review' },
  ] }, workspace, 'dated')).toBe(false)
  expect(matchesAutomationConditions({ ...automation, conditions: [] }, workspace, 'dated')).toBe(true)
  expect(matchesAutomationConditions({ ...automation, conditions: [] }, workspace, 'missing')).toBe(false)
  expect(workspace).toEqual(before)
})
