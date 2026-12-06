import type { Task } from './task'

export interface TaskSummary {
  total: number
  todo: number
  doing: number
  done: number
}

export function summarizeTasks(tasks: Array<Task>): TaskSummary {
  const summary: TaskSummary = { total: tasks.length, todo: 0, doing: 0, done: 0 }
  for (const task of tasks) {summary[task.status]++}
  return summary
}
