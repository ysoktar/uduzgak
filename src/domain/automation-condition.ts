import type { AutomationCondition } from './automation'

import type { WorkspaceState } from './workspace'

type WorkspaceTask = WorkspaceState['tasks'][number]

function matchesConditionAgainstTask(
  condition: AutomationCondition,
  task: WorkspaceTask,
): boolean {
  switch (condition.kind) {
    case 'project':
      return task.projectId === condition.projectId

    case 'status':
      return task.status === condition.status

    case 'priority':
      return task.priority === condition.priority

    case 'dueDate.present':
      return (task.dueDate !== undefined) === condition.present

    case 'tag':
      return (task.tagIds ?? []).includes(condition.tagId)

    default:
      return false
  }
}

/** Match prevalidated rules against one task snapshot. */
export function matchesTaskConditions(
  conditions: ReadonlyArray<AutomationCondition>,
  task: WorkspaceTask | undefined,
): boolean {
  return task !== undefined && conditions.every(condition => matchesConditionAgainstTask(condition, task))
}
