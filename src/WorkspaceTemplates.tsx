import { useState } from 'react'
import type { Project } from './domain/project'
import type { TaskList } from './domain/task-list'
import type { TaskTemplate } from './domain/task-template'
import type { ProjectTemplate } from './domain/project-template'
import { errorMessage } from './workspace-ui-error'

export interface WorkspaceTemplateCommands {
  onSaveProjectTemplate?: (projectId: string, name: string) => void | boolean
  onCreateProjectFromTemplate?: (templateId: string) => void | boolean
  onDeleteProjectTemplate?: (templateId: string) => void | boolean
  onSaveTaskTemplate?: (taskId: string, name: string) => void | boolean
  onCreateTaskFromTemplate?: (templateId: string, projectId: string, listId?: string) => void | boolean
  onDeleteTaskTemplate?: (templateId: string) => void | boolean
}

interface WorkspaceTemplatesProps extends WorkspaceTemplateCommands {
  taskTemplates: Array<TaskTemplate>
  projectTemplates: Array<ProjectTemplate>
  activeProjects: Array<Project>
  lists: Array<TaskList>
  setError: (message: string | null) => void
}

export function WorkspaceTemplates({
  taskTemplates, projectTemplates, activeProjects, lists,
  onCreateTaskFromTemplate, onCreateProjectFromTemplate,
  onDeleteTaskTemplate, onDeleteProjectTemplate, setError,
}: WorkspaceTemplatesProps) {
  const [taskTemplateProjects, setTaskTemplateProjects] = useState(new Map<string, string>())
  const [taskTemplateLists, setTaskTemplateLists] = useState(new Map<string, string>())
  return (
    <>
      {taskTemplates.length > 0 ? (
        <section>
          <h2>Task templates</h2>
          <ul>
            {taskTemplates.map((template) => {
              const selectedProjectId =
                activeProjects.find(project => project.id === taskTemplateProjects.get(template.id))?.id ?? activeProjects[0]?.id ?? ''
              const templateLists = lists.filter(
                (list) => list.projectId === selectedProjectId,
              )
              const selectedListId = templateLists.find(list => list.id === taskTemplateLists.get(template.id))?.id ?? ''

              return (
                <li key={template.id}>
                  <span>{template.name}</span>
                  <label htmlFor={`task-template-project-${template.id}`}>
                    Project for task template {template.name}
                  </label>
                  <select
                    id={`task-template-project-${template.id}`}
                    value={selectedProjectId}
                    onChange={(event) => {
                      setTaskTemplateProjects(current => new Map(current).set(template.id, event.target.value))
                      setTaskTemplateLists(current => new Map(current).set(template.id, ''))
                    }}
                  >
                    {activeProjects.length === 0 ? (
                      <option value="">No active projects</option>
                    ) : null}
                    {activeProjects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor={`task-template-list-${template.id}`}>
                    List for task template {template.name}
                  </label>
                  <select
                    id={`task-template-list-${template.id}`}
                    value={selectedListId}
                    onChange={(event) =>
                      setTaskTemplateLists(current => new Map(current).set(template.id, event.target.value))
                    }
                  >
                    <option value="">No list</option>
                    {templateLists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.name}
                      </option>
                    ))}
                  </select>
                  {onCreateTaskFromTemplate ? (
                    <button
                      type="button"
                      disabled={!selectedProjectId}
                      onClick={() => {
                        try {
                          if (onCreateTaskFromTemplate(
                            template.id,
                            selectedProjectId,
                            selectedListId || undefined,
                          ) === false) {return}
                          setError(null)
                        } catch (error_) {
                          setError(errorMessage(error_))
                        }
                      }}
                    >
                      Create task from template {template.name}
                    </button>
                  ) : null}
                  {onDeleteTaskTemplate ? (
                    <button
                      type="button"
                      onClick={() => onDeleteTaskTemplate(template.id)}
                    >
                      Delete task template {template.name}
                    </button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {projectTemplates.length > 0 ? (
        <section>
          <h2>Project templates</h2>
          <ul>
            {projectTemplates.map((template) => (
              <li key={template.id}>
                <span>{template.name}</span>
                {onCreateProjectFromTemplate ? (
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        if (onCreateProjectFromTemplate(template.id) === false) {return}
                        setError(null)
                      } catch (error_) {
                        setError(errorMessage(error_))
                      }
                    }}
                  >
                    Create project from template {template.name}
                  </button>
                ) : null}
                {onDeleteProjectTemplate ? (
                  <button
                    type="button"
                    onClick={() => onDeleteProjectTemplate(template.id)}
                  >
                    Delete project template {template.name}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
