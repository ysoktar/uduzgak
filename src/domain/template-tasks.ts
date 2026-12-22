import { createChecklistItem } from './checklist'
import type { Task, TaskPriority, TaskStatus } from './task'

export interface TaskTemplateChecklistItem {
  text: string
  completed: boolean
}

export interface TaskTemplateTask {
  key: string
  title: string
  status: TaskStatus
  priority: TaskPriority
  description?: string
  estimateMinutes?: number
  parentTaskKey?: string
  checklist?: Array<TaskTemplateChecklistItem>
}

export function captureTemplateTask(task: Task, included: ReadonlySet<string>): TaskTemplateTask {
  const blueprint: TaskTemplateTask = {
    key: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
  }
  if (task.description !== undefined) {blueprint.description = task.description}
  if (task.estimateMinutes !== undefined) {blueprint.estimateMinutes = task.estimateMinutes}
  if (task.parentTaskId !== undefined && included.has(task.parentTaskId)) {
    blueprint.parentTaskKey = task.parentTaskId
  }
  if (task.checklist !== undefined) {
    blueprint.checklist = task.checklist.map(({ text, completed }) => ({ text, completed }))
  }
  return blueprint
}

export function instantiateTemplateTasks<T extends TaskTemplateTask>(
  blueprints: ReadonlyArray<T>,
  kind: 'Project' | 'Task',
  nextId: () => string,
  create: (blueprint: T, id: string) => Task,
) {
  // Reserve all task IDs before resolving forward references or allocating checklist IDs.
  const taskIds = new Map(blueprints.map(item => [item.key, nextId()]))
  const tasks = blueprints.map(blueprint => {
    const id = taskIds.get(blueprint.key)
    if (id === undefined) {throw new Error(`${kind} template task identity is invalid`)}
    const task = create(blueprint, id)
    if (blueprint.description !== undefined) {task.description = blueprint.description}
    if (blueprint.estimateMinutes !== undefined) {task.estimateMinutes = blueprint.estimateMinutes}
    if (blueprint.parentTaskKey !== undefined) {
      const parent = taskIds.get(blueprint.parentTaskKey)
      if (parent === undefined) {throw new Error(`${kind} template parent task is invalid`)}
      task.parentTaskId = parent
    }
    if (blueprint.checklist !== undefined) {
      task.checklist = blueprint.checklist.map(item => ({
        ...createChecklistItem({ id: nextId(), text: item.text }),
        completed: item.completed,
      }))
    }
    return task
  })
  return { tasks, taskIds }
}
