import { captureTemplateTask, instantiateTemplateTasks } from './template-tasks'
import type { TaskTemplateTask } from './template-tasks'
import type { Task } from './task'
import type { Project } from './project'
import { createTaskList } from './task-list'
import type { TaskList } from './task-list'
import { createTask } from './task'

export type { TaskTemplateChecklistItem as ProjectTemplateChecklistItem } from './template-tasks'

export interface ProjectTemplateList {
  key: string
  name: string
}

export interface ProjectTemplateTask extends TaskTemplateTask {
  listKey?: string
}

export interface ProjectTemplate {
  id: string
  name: string
  createdAt: string
  projectName: string
  projectDescription?: string
  lists: Array<ProjectTemplateList>
  tasks: Array<ProjectTemplateTask>
}

export interface CreateProjectTemplateInput {
  id: string
  name: string
  now: string
  project: Project
  lists: Array<TaskList>
  tasks: Array<Task>
}

export interface InstantiateProjectTemplateInput {
  now: string
  nextId(): string
}

export interface ProjectTemplateInstance {
  project: Project
  lists: Array<TaskList>
  tasks: Array<Task>
}

export function createProjectTemplate(
  input: CreateProjectTemplateInput,
): ProjectTemplate {
  const name = input.name.trim()

  if (!name) {
    throw new Error('Project template name is required')
  }

  const projectLists = input.lists.filter(
    (list) => list.projectId === input.project.id,
  )
  const activeTasks = input.tasks.filter(
    (task) =>
      task.projectId === input.project.id && task.archivedAt === undefined,
  )
  const activeTaskIds = new Set(activeTasks.map((task) => task.id))

  const template: ProjectTemplate = {
    id: input.id,
    name,
    createdAt: input.now,
    projectName: input.project.name,
    lists: projectLists.map((list) => ({
      key: list.id,
      name: list.name,
    })),
    tasks: activeTasks.map((task) => {
      const blueprint: ProjectTemplateTask = captureTemplateTask(task, activeTaskIds)
      if (task.listId !== undefined) {blueprint.listKey = task.listId}
      return blueprint
    }),
  }

  if (input.project.description !== undefined) {
    template.projectDescription = input.project.description
  }

  return template
}

export function instantiateProjectTemplate(
  template: ProjectTemplate,
  input: InstantiateProjectTemplateInput,
): ProjectTemplateInstance {
  const project: Project = {
    id: input.nextId(),
    name: template.projectName,
    createdAt: input.now,
  }

  if (template.projectDescription !== undefined) {
    project.description = template.projectDescription
  }

  const listIds = new Map<string, string>()
  const lists = template.lists.map((blueprint) => {
    const id = input.nextId()
    listIds.set(blueprint.key, id)

    return createTaskList({
      id,
      projectId: project.id,
      name: blueprint.name,
      now: input.now,
    })
  })

  const { tasks } = instantiateTemplateTasks(template.tasks, 'Project', () => input.nextId(), (blueprint, id) => {
    const listId =
      blueprint.listKey === undefined
        ? undefined
        : listIds.get(blueprint.listKey)

    if (blueprint.listKey !== undefined && listId === undefined) {
      throw new Error('Project template task list is invalid')
    }

    const task = createTask({
      id,
      projectId: project.id,
      title: blueprint.title,
      now: input.now,
      listId,
    })

    task.status = blueprint.status
    task.priority = blueprint.priority

    return task
  })

  return { project, lists, tasks }
}
