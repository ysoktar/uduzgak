import type { Goal } from './goal'
import type { TaskRelationship } from './task-relationship'
import type { Task } from './task'

export function collectTaskSubtreeIds(tasks: Array<Task>, rootTaskId: string): Set<string> {
  const taskIds = new Set([rootTaskId])
  let changed = true

  while (changed) {
    changed = false

    for (const task of tasks) {
      if (
        task.parentTaskId !== undefined &&
        taskIds.has(task.parentTaskId) &&
        !taskIds.has(task.id)
      ) {
        taskIds.add(task.id)
        changed = true
      }
    }
  }

  return taskIds
}

export function createsDependencyCycle(
  relationships: Array<TaskRelationship>,
  sourceTaskId: string,
  targetTaskId: string,
): boolean {
  const adjacency = new Map<string, Array<string>>()

  for (const relationship of relationships) {
    if (relationship.type !== 'blocks') {
      continue
    }

    const targets = adjacency.get(relationship.sourceTaskId) ?? []
    targets.push(relationship.targetTaskId)
    adjacency.set(relationship.sourceTaskId, targets)
  }

  const pending = [targetTaskId]
  const visited = new Set<string>()

  while (pending.length > 0) {
    const current = pending.pop()

    if (current === undefined || visited.has(current)) {
      continue
    }

    if (current === sourceTaskId) {
      return true
    }

    visited.add(current)
    pending.push(...(adjacency.get(current) ?? []))
  }

  return false
}


export function removeGoalTaskLinksForDeletedTasks(
  goals: Array<Goal> | undefined,
  deletedTaskIds: Set<string>,
): Array<Goal> | undefined {
  if (goals === undefined) {
    return undefined
  }

  return goals.map((goal) => {
    if (goal.linkedTaskIds === undefined) {
      return goal
    }
    const linkedTaskIds = goal.linkedTaskIds.filter((taskId) => !deletedTaskIds.has(taskId))
    if (linkedTaskIds.length === goal.linkedTaskIds.length) {
      return goal
    }
    const next = { ...goal }
    if (linkedTaskIds.length === 0) {
      delete next.linkedTaskIds
    } else {
      next.linkedTaskIds = linkedTaskIds
    }
    return next
  })
}
