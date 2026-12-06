import { assertWorkspaceShape } from './workspace-storage-shapes'
import {
  normalizeDateCustomFieldValue,
  validateCustomFieldFormulaDependencies,
  type CustomFieldDefinition,
} from '../domain/custom-field'
import type { TaskRelationshipType } from '../domain/task-relationship'
import { emptyWorkspace, type WorkspaceState } from '../domain/workspace'
import {
  migrateVersionedDocument,
  VersionedDocumentMigrationError,
  type VersionedDocumentMigrationResult,
  type VersionedDocumentMigrations,
} from './versioned-document'

const STORAGE_KEY = 'workspace-app.workspace'
const STORAGE_VERSION = 1
const WORKSPACE_STORAGE_MIGRATIONS: VersionedDocumentMigrations = {}

export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface StoredWorkspaceV1 {
  version: 1
  workspace: WorkspaceState
}

function invalidStorage(): never {
  throw new Error('Workspace storage is invalid')
}

export function migrateWorkspaceStorageDocument(
  value: unknown,
): VersionedDocumentMigrationResult {
  try {
    return migrateVersionedDocument(
      value,
      STORAGE_VERSION,
      WORKSPACE_STORAGE_MIGRATIONS,
    )
  } catch (error) {
    if (
      error instanceof VersionedDocumentMigrationError &&
      (error.code === 'unsupported-version' ||
        error.code === 'missing-migration')
    ) {
      throw new Error('Unsupported workspace storage version', { cause: error })
    }

    invalidStorage()
  }
}



export function loadWorkspace(store: KeyValueStore): WorkspaceState {
  const raw = store.getItem(STORAGE_KEY)

  if (raw === null) {
    return emptyWorkspace
  }

  let parsed: unknown

  try {
    parsed = JSON.parse(raw)
  } catch {
    invalidStorage()
  }

  const document = migrateWorkspaceStorageDocument(parsed).document
  const workspace = document.workspace

  assertWorkspaceShape(workspace)

  const areas = workspace.areas ?? []
  const lists = workspace.lists ?? []
  const tags = workspace.tags ?? []
  const people = workspace.people ?? []
  const customFields = workspace.customFields ?? []
  const relationships = workspace.relationships ?? []
  const projectTemplates = workspace.projectTemplates ?? []
  const taskTemplates = workspace.taskTemplates ?? []
  const activity = workspace.activity ?? []
  const automations = workspace.automations ?? []
  const goals = workspace.goals ?? []
  const knowledgeDocuments = workspace.knowledgeDocuments ?? []

  if (
    activity.some(
      (entry, index) =>
        (entry as { sequence: number }).sequence !== index + 1,
    )
  ) {
    invalidStorage()
  }

  const automationIds = new Set(
    automations.map((automation) => (automation as { id: string }).id),
  )

  if (automationIds.size !== automations.length) {
    invalidStorage()
  }

  const goalIds = new Set(
    goals.map((goal) => (goal as { id: string }).id),
  )

  if (goalIds.size !== goals.length) {
    invalidStorage()
  }

  const knowledgeDocumentIds = new Set(
    knowledgeDocuments.map(
      (document) => (document as { id: string }).id,
    ),
  )

  if (knowledgeDocumentIds.size !== knowledgeDocuments.length) {
    invalidStorage()
  }

  const areaIds = new Set(
    areas.map((area) => (area as { id: string }).id),
  )

  if (areaIds.size !== areas.length) {
    invalidStorage()
  }

  if (
    workspace.projects.some(
      (project) =>
        (project as { areaId?: string }).areaId !== undefined &&
        !areaIds.has((project as { areaId: string }).areaId),
    )
  ) {
    invalidStorage()
  }

  const tagIds = new Set(
    tags.map((tag) => (tag as { id: string }).id),
  )

  if (tagIds.size !== tags.length) {
    invalidStorage()
  }

  const personIds = new Set(
    people.map((person) => (person as { id: string }).id),
  )

  if (personIds.size !== people.length) {
    invalidStorage()
  }

  const customFieldIds = new Set(
    customFields.map((field) => (field as { id: string }).id),
  )

  if (customFieldIds.size !== customFields.length) {
    invalidStorage()
  }

  const customFieldsById = new Map(
    customFields.map((field) => [
      (field as { id: string }).id,
      field as {
        id: string
        type: 'text' | 'number' | 'checkbox' | 'select' | 'date' | 'formula'
        options?: Array<{ id: string; name: string }>
        formula?: {
          leftFieldId: string
          operator: '+' | '-' | '*' | '/'
          rightFieldId: string
        }
      },
    ]),
  )

  try {
    validateCustomFieldFormulaDependencies(
      customFields as CustomFieldDefinition[],
    )
  } catch {
    invalidStorage()
  }

  const projectIds = new Set(
    workspace.projects.map((project) => (project as { id: string }).id),
  )

  if (projectIds.size !== workspace.projects.length) {
    invalidStorage()
  }

  if (
    knowledgeDocuments.some((document) => {
      const projectId = (document as { projectId?: string }).projectId
      return projectId !== undefined && !projectIds.has(projectId)
    })
  ) {
    invalidStorage()
  }

  const projectTemplateIds = new Set(
    projectTemplates.map(
      (template) => (template as { id: string }).id,
    ),
  )

  if (projectTemplateIds.size !== projectTemplates.length) {
    invalidStorage()
  }

  const taskTemplateIds = new Set(
    taskTemplates.map((template) => (template as { id: string }).id),
  )

  if (taskTemplateIds.size !== taskTemplates.length) {
    invalidStorage()
  }

  const listIds = new Set(
    lists.map((list) => (list as { id: string }).id),
  )

  if (listIds.size !== lists.length) {
    invalidStorage()
  }

  if (
    lists.some(
      (list) =>
        !projectIds.has((list as { projectId: string }).projectId),
    )
  ) {
    invalidStorage()
  }

  const listProjects = new Map(
    lists.map((list) => [
      (list as { id: string }).id,
      (list as { projectId: string }).projectId,
    ]),
  )

  const taskIds = new Set(
    workspace.tasks.map((task) => (task as { id: string }).id),
  )

  if (taskIds.size !== workspace.tasks.length) {
    invalidStorage()
  }

  if (
    goals.some((goal) =>
      ((goal as { linkedTaskIds?: string[] }).linkedTaskIds ?? []).some(
        (taskId) => !taskIds.has(taskId),
      ),
    )
  ) {
    invalidStorage()
  }

  if (
    workspace.tasks.some(
      (task) => !projectIds.has((task as { projectId: string }).projectId),
    )
  ) {
    invalidStorage()
  }

  if (
    workspace.tasks.some((task) => {
      const listId = (task as { listId?: string }).listId

      if (listId === undefined) {
        return false
      }

      const listProjectId = listProjects.get(listId)

      return (
        listProjectId === undefined ||
        listProjectId !== (task as { projectId: string }).projectId
      )
    })
  ) {
    invalidStorage()
  }

  if (
    workspace.tasks.some((task) => {
      const checklist = (task as { checklist?: Array<{ id: string }> })
        .checklist

      if (checklist === undefined) {
        return false
      }

      const checklistIds = new Set(checklist.map((item) => item.id))

      return checklistIds.size !== checklist.length
    })
  ) {
    invalidStorage()
  }

  if (
    workspace.tasks.some((task) => {
      const assignedTagIds = (task as { tagIds?: string[] }).tagIds

      if (assignedTagIds === undefined) {
        return false
      }

      const uniqueTagIds = new Set(assignedTagIds)

      return (
        uniqueTagIds.size !== assignedTagIds.length ||
        assignedTagIds.some((tagId) => !tagIds.has(tagId))
      )
    })
  ) {
    invalidStorage()
  }

  if (
    workspace.tasks.some((task) => {
      const assigneeIds = (task as { assigneeIds?: string[] })
        .assigneeIds

      if (assigneeIds === undefined) {
        return false
      }

      const uniqueAssigneeIds = new Set(assigneeIds)

      return (
        uniqueAssigneeIds.size !== assigneeIds.length ||
        assigneeIds.some((personId) => !personIds.has(personId))
      )
    })
  ) {
    invalidStorage()
  }

  if (
    workspace.tasks.some((task) => {
      const values = (
        task as {
          customFieldValues?: Record<string, unknown>
        }
      ).customFieldValues

      if (values === undefined) {
        return false
      }

      return Object.entries(values).some(([fieldId, value]) => {
        const field = customFieldsById.get(fieldId)

        if (!field) {
          return true
        }

        if (field.type === 'text') {
          return typeof value !== 'string'
        }

        if (field.type === 'number') {
          return (
            typeof value !== 'number' ||
            !Number.isFinite(value)
          )
        }

        if (field.type === 'checkbox') {
          return typeof value !== 'boolean'
        }

        if (field.type === 'date') {
          if (typeof value !== 'string') {
            return true
          }

          try {
            return normalizeDateCustomFieldValue(value) !== value
          } catch {
            return true
          }
        }

        if (field.type === 'formula') {
          return true
        }

        return (
          typeof value !== 'string' ||
          !(field.options ?? []).some((option) => option.id === value)
        )
      })
    })
  ) {
    invalidStorage()
  }

  const relationshipIds = new Set(
    relationships.map(
      (relationship) =>
        (relationship as { id: string }).id,
    ),
  )

  if (relationshipIds.size !== relationships.length) {
    invalidStorage()
  }

  const relationshipKeys = new Set<string>()
  for (const relationshipValue of relationships) {
    const relationship = relationshipValue as {
      type: TaskRelationshipType
      sourceTaskId: string
      targetTaskId: string
    }

    if (
      relationship.sourceTaskId === relationship.targetTaskId ||
      !taskIds.has(relationship.sourceTaskId) ||
      !taskIds.has(relationship.targetTaskId)
    ) {
      invalidStorage()
    }

    const endpoints =
      relationship.type === 'related'
        ? [
            relationship.sourceTaskId,
            relationship.targetTaskId,
          ].sort()
        : [relationship.sourceTaskId, relationship.targetTaskId]
    const key = `${relationship.type}:${endpoints[0]}:${endpoints[1]}`

    if (relationshipKeys.has(key)) {
      invalidStorage()
    }

    relationshipKeys.add(key)
  }

  const dependencyAdjacency = new Map<string, string[]>()
  for (const relationshipValue of relationships) {
    const relationship = relationshipValue as {
      type: TaskRelationshipType
      sourceTaskId: string
      targetTaskId: string
    }

    if (relationship.type !== 'blocks') {
      continue
    }

    const targets =
      dependencyAdjacency.get(relationship.sourceTaskId) ?? []
    targets.push(relationship.targetTaskId)
    dependencyAdjacency.set(relationship.sourceTaskId, targets)
  }

  for (const taskId of taskIds) {
    const pending = [...(dependencyAdjacency.get(taskId) ?? [])]
    const visited = new Set<string>()

    while (pending.length > 0) {
      const current = pending.pop()

      if (current === undefined) {
        continue
      }

      if (current === taskId) {
        invalidStorage()
      }

      if (visited.has(current)) {
        continue
      }

      visited.add(current)
      pending.push(...(dependencyAdjacency.get(current) ?? []))
    }
  }

  const tasksById = new Map(
    workspace.tasks.map((task) => [
      (task as { id: string }).id,
      task as {
        id: string
        projectId: string
        parentTaskId?: string
      },
    ]),
  )

  if (
    workspace.tasks.some((task) => {
      const current = task as {
        id: string
        projectId: string
        parentTaskId?: string
      }

      if (current.parentTaskId === undefined) {
        return false
      }

      const parent = tasksById.get(current.parentTaskId)

      return parent === undefined || parent.projectId !== current.projectId
    })
  ) {
    invalidStorage()
  }

  for (const task of workspace.tasks) {
    const start = task as {
      id: string
      parentTaskId?: string
    }
    const visited = new Set<string>()
    let current:
      | {
          id: string
          parentTaskId?: string
        }
      | undefined = start

    while (current?.parentTaskId !== undefined) {
      if (visited.has(current.id)) {
        invalidStorage()
      }

      visited.add(current.id)
      current = tasksById.get(current.parentTaskId)
    }
  }

  return workspace as unknown as WorkspaceState
}

export function saveWorkspace(
  store: KeyValueStore,
  workspace: WorkspaceState,
): void {
  const document: StoredWorkspaceV1 = {
    version: STORAGE_VERSION,
    workspace,
  }

  store.setItem(STORAGE_KEY, JSON.stringify(document))
}
