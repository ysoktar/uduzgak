import { expect, it } from 'vitest'
import { createAutomation } from './automation'
import type { AutomationTrigger } from './automation'
import { indexAutomationTriggers } from './automation-trigger'
import type { TaskActivityEntry, TaskActivityEvent } from './task-activity'

const occurredAt = '2026-09-26T00:00:00.000Z'
const created = { kind: 'task.created', projectId: 'project-1', projectName: 'Inbox' } as const
const statusChanged = { kind: 'task.statusChanged', from: 'todo', to: 'doing' } as const
const titleChanged = { kind: 'task.titleChanged', from: 'Old', to: 'New' } as const

function automation(id: string, kind: AutomationTrigger['kind'], enabled = true) {
  return createAutomation({ id, name: id, enabled, trigger: { kind } })
}

function entry(event: TaskActivityEvent, sequence: number): TaskActivityEntry {
  return { sequence, occurredAt, taskId: 'task-1', taskTitle: 'Prepare launch notes', event }
}

it('matches every supported Activity event and skips disabled rules', () => {
  const events: Array<TaskActivityEvent & { kind: AutomationTrigger['kind'] }> = [
    created,
    statusChanged,
    { kind: 'task.priorityChanged', from: 'normal', to: 'high' },
    { kind: 'task.dueDateChanged', from: null, to: '2026-10-01' },
    { kind: 'task.dueDateChanged', from: '2026-10-01', to: null },
    { kind: 'task.archived' },
    { kind: 'task.restored' },
  ]
  for (const [index, event] of events.entries()) {
    const id = `automation-${index}`
    const activity = entry(event, index + 1)
    const rule = automation(id, event.kind)
    const matching = indexAutomationTriggers([rule, automation('disabled', event.kind, false)])
    expect(matching(activity)).toEqual([rule])
    expect(matching(entry(titleChanged, 100))).toEqual([])
  }
})

it('orders matches by Activity then Automation order and skips disabled or unrelated events', () => {
  const automations = [
    automation('created-a', 'task.created'),
    automation('created-disabled', 'task.created', false),
    automation('created-b', 'task.created'),
    automation('status-a', 'task.statusChanged'),
  ]
  const matching = indexAutomationTriggers(automations)
  const entries = [entry(created, 1), entry(titleChanged, 2), entry(statusChanged, 3)]
  expect(entries.flatMap(activity => matching(activity).map(rule => rule.id))).toEqual(['created-a', 'created-b', 'status-a'])
})
