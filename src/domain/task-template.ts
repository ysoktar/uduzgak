import { captureTemplateTask, instantiateTemplateTasks } from './template-tasks'
import type { TaskTemplateTask } from './template-tasks'
import type { Task } from './task'
import { collectTaskSubtreeIds } from './task-hierarchy'

export type { TaskTemplateChecklistItem, TaskTemplateTask } from './template-tasks'

export interface TaskTemplate {
  id: string
  name: string
  createdAt: string
  rootTaskKey: string
  tasks: Array<TaskTemplateTask>
}

export interface CreateTaskTemplateInput {
  id: string
  name: string
  now: string
  rootTask: Task
  tasks: Array<Task>
}

export interface InstantiateTaskTemplateInput {
  projectId: string
  listId?: string
  now: string
  nextId(): string
}

export interface TaskTemplateInstance {
  rootTask: Task
  tasks: Array<Task>
}

export function createTaskTemplate(input: CreateTaskTemplateInput): TaskTemplate {
  const name = input.name.trim()

  if (!name) {
    throw new Error('Task template name is required')
  }

  if (input.rootTask.archivedAt !== undefined) {
    throw new Error('Cannot template an archived task')
  }

  const includedIds = collectTaskSubtreeIds(
    input.tasks.filter(task => task.archivedAt === undefined),
    [input.rootTask.id],
  )

  const subtree = [
    input.rootTask,
    ...input.tasks.filter(
      (task) => task.id !== input.rootTask.id && includedIds.has(task.id),
    ),
  ]

  return {
    id: input.id,
    name,
    createdAt: input.now,
    rootTaskKey: input.rootTask.id,
    tasks: subtree.map(task => captureTemplateTask(task, includedIds)),
  }
}

export function instantiateTaskTemplate(
  template: TaskTemplate,
  input: InstantiateTaskTemplateInput,
): TaskTemplateInstance {
  const projectId = input.projectId.trim()

  if (!projectId) {
    throw new Error('Task template project is required')
  }

  const listId = input.listId?.trim()
  if (input.listId !== undefined && !listId) {
    throw new Error('Task template list is required')
  }

  const { tasks, taskIds } = instantiateTemplateTasks(template.tasks, 'Task', () => input.nextId(), (blueprint, id) => {
    const task: Task = {
      id,
      projectId,
      title: blueprint.title,
      status: blueprint.status,
      priority: blueprint.priority,
      createdAt: input.now,
    }
    if (listId !== undefined) {task.listId = listId}
    return task
  })

  const rootTask = tasks.find(
    (task) => task.id === taskIds.get(template.rootTaskKey),
  )

  if (rootTask === undefined) {
    throw new Error('Task template root task is invalid')
  }

  return { rootTask, tasks }
}
