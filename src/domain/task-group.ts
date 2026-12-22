import { createTaskBoardColumns } from './task-board'
import type { Task } from './task'
import type { TaskList } from './task-list'

export type TaskGroup = 'none' | 'status' | 'priority' | 'list'

export interface TaskGroupBucket {
  key: string
  label: string
  tasks: Array<Task>
}

export function groupTasks(
  tasks: Array<Task>,
  group: TaskGroup,
  lists: Array<TaskList> = [],
): Array<TaskGroupBucket> {
  if (tasks.length === 0) {
    return []
  }

  if (group === 'none') {
    return [{ key: 'all', label: 'All tasks', tasks }]
  }

  if (group === 'status') {
    return createTaskBoardColumns(tasks).filter(bucket => bucket.tasks.length > 0)
  }

  if (group === 'priority') {
    return [
      { key: 'high', label: 'High', tasks: tasks.filter(task => task.priority === 'high') },
      { key: 'normal', label: 'Normal', tasks: tasks.filter(task => task.priority === 'normal') },
      { key: 'low', label: 'Low', tasks: tasks.filter(task => task.priority === 'low') },
    ].filter(bucket => bucket.tasks.length > 0)
  }

  const byList = new Map<string, TaskGroupBucket>()
  for (const list of lists) {
    byList.set(list.id, { key: `list:${list.id}`, label: list.name, tasks: [] })
  }
  const unassigned: TaskGroupBucket = { key: 'no-list', label: 'No list', tasks: [] }
  for (const task of tasks) {
    const bucket = task.listId === undefined ? unassigned : byList.get(task.listId) ?? unassigned
    bucket.tasks.push(task)
  }
  return [...byList.values(), unassigned].filter(bucket => bucket.tasks.length > 0)
}
