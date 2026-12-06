import type { Task, TaskPriority, TaskStatus } from '../domain/task'
import type { ActivityTrackableWorkspaceAction } from '../domain/workspace'
import type { PreviewedTaskChange } from './task-change-preview'

interface ReviewedTaskCommands {
  renameTask(taskId: string, title: string): void
  changeTaskStatus(taskId: string, status: TaskStatus): void
  changeTaskPriority(taskId: string, priority: TaskPriority): void
}

type ReviewedTaskAction = Extract<ActivityTrackableWorkspaceAction,
  { type: 'task/titleChanged' | 'task/statusChanged' | 'task/priorityChanged' }>

export function planReviewedTaskChanges(
  tasks: ReadonlyArray<Task>,
  changes: ReadonlyArray<PreviewedTaskChange>,
): Array<ReviewedTaskAction> {
  const taskById = new Map(tasks.map(task => [task.id, task]))
  const seen = new Set<string>()
  return changes.map(change => {
    const task = taskById.get(change.taskId)
    if (!task || task.archivedAt !== undefined)
      {throw new Error('Unknown or archived reviewed Task')}
    const { field, after, taskId } = change
    if (field !== 'title' && field !== 'status' && field !== 'priority')
      {throw new Error('Invalid reviewed Task change')}
    const key = taskId + ':' + field
    if (seen.has(key)) {throw new Error('Duplicate reviewed Task field')}
    seen.add(key)
    if (task[field] !== change.before)
      {throw new Error('Stale reviewed Task change')}

    switch (field) {
      case 'title':
        if (typeof after === 'string' && after.trim())
          {return { type: 'task/titleChanged', taskId, title: after }}
        break
      case 'status':
        if (after === 'todo' || after === 'doing' || after === 'done')
          {return { type: 'task/statusChanged', taskId, status: after }}
        break
      case 'priority':
        if (after === 'low' || after === 'normal' || after === 'high')
          {return { type: 'task/priorityChanged', taskId, priority: after }}
    }
    throw new Error('Invalid reviewed Task change')
  })
}

export function applyReviewedTaskChanges(
  tasks: ReadonlyArray<Task>,
  changes: ReadonlyArray<PreviewedTaskChange>,
  commands: ReviewedTaskCommands,
): void {
  for (const action of planReviewedTaskChanges(tasks, changes)) {
    switch (action.type) {
      case 'task/titleChanged':
        commands.renameTask(action.taskId, action.title)
        break
      case 'task/statusChanged':
        commands.changeTaskStatus(action.taskId, action.status)
        break
      case 'task/priorityChanged':
        commands.changeTaskPriority(action.taskId, action.priority)
    }
  }
}
