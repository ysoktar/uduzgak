import {
  renameAutomation,
  setAutomationActions,
  setAutomationConditions,
  setAutomationEnabled,
  setAutomationTrigger,
  validateAutomation,
} from './automation'
import {
  linkGoalTask,
  renameGoal,
  setGoalDescription,
  setGoalTargetType,
  setGoalValues,
  unlinkGoalTask,
  validateGoal,
} from './goal'
import {
  linkKnowledgeDocumentToProject,
  renameKnowledgeDocument,
  setKnowledgeDocumentContent,
  setKnowledgeDocumentKind,
  setKnowledgeDocumentSourceOfTruth,
  unlinkKnowledgeDocumentFromProject,
  validateKnowledgeDocument,
} from './knowledge-document'
import { renameArea } from './area'
import {
  addCustomFieldOption,
  clearCustomFieldFormula,
  configureCustomFieldFormula,
  deleteCustomFieldOption,
  migrateCustomFieldType,
  renameCustomField,
  renameCustomFieldOption,
  validateCustomFieldFormulaDependencies,
} from './custom-field'
import { renamePerson } from './person'
import { renameTag } from './tag'
import { moveItemWithinGroup } from './manual-order'
import { moveProjectToArea } from './project'
import type { WorkspaceState, WorkspaceBaseAction } from './workspace-model'

type reduceCollectionsAction = Extract<
  WorkspaceBaseAction,
  { type:
    | 'knowledgeDocument/added'
    | 'knowledgeDocument/titleChanged'
    | 'knowledgeDocument/contentChanged'
    | 'knowledgeDocument/kindChanged'
    | 'knowledgeDocument/projectChanged'
    | 'knowledgeDocument/sourceOfTruthChanged'
    | 'knowledgeDocument/deleted'
    | 'automation/added'
    | 'automation/nameChanged'
    | 'automation/enabledChanged'
    | 'automation/triggerChanged'
    | 'automation/conditionsChanged'
    | 'automation/actionsChanged'
    | 'automation/deleted'
    | 'goal/added'
    | 'goal/nameChanged'
    | 'goal/descriptionChanged'
    | 'goal/targetTypeChanged'
    | 'goal/valuesChanged'
    | 'goal/taskLinked'
    | 'goal/taskUnlinked'
    | 'goal/deleted'
    | 'area/added'
    | 'area/nameChanged'
    | 'area/moved'
    | 'area/deleted'
    | 'customField/added'
    | 'customField/nameChanged'
    | 'customField/typeChanged'
    | 'customField/formulaChanged'
    | 'customField/optionAdded'
    | 'customField/optionNameChanged'
    | 'customField/optionDeleted'
    | 'customField/deleted'
    | 'person/added'
    | 'person/nameChanged'
    | 'person/deleted'
    | 'tag/added'
    | 'tag/nameChanged'
    | 'tag/deleted'
  }
>

export function reduceCollections(
  state: WorkspaceState,
  action: reduceCollectionsAction,
): WorkspaceState {
  switch (action.type) {
    case 'knowledgeDocument/added': {
      validateKnowledgeDocument(action.document)

      if (
        action.document.projectId !== undefined &&
        !state.projects.some((project) => project.id === action.document.projectId)
      ) {
        throw new Error('Cannot add a Knowledge document linked to a missing Project')
      }

      if (
        (state.knowledgeDocuments ?? []).some(
          (document) => document.id === action.document.id,
        )
      ) {
        throw new Error('Knowledge document id must be unique')
      }

      return {
        ...state,
        knowledgeDocuments: [
          ...(state.knowledgeDocuments ?? []),
          action.document,
        ],
      }
    }

    case 'knowledgeDocument/titleChanged':
      return {
        ...state,
        knowledgeDocuments: (state.knowledgeDocuments ?? []).map((document) =>
          document.id === action.documentId
            ? renameKnowledgeDocument(document, action.title)
            : document,
        ),
      }

    case 'knowledgeDocument/contentChanged':
      return {
        ...state,
        knowledgeDocuments: (state.knowledgeDocuments ?? []).map((document) =>
          document.id === action.documentId
            ? setKnowledgeDocumentContent(document, action.content)
            : document,
        ),
      }

    case 'knowledgeDocument/kindChanged':
      return {
        ...state,
        knowledgeDocuments: (state.knowledgeDocuments ?? []).map((document) =>
          document.id === action.documentId
            ? setKnowledgeDocumentKind(document, action.kind)
            : document,
        ),
      }

    case 'knowledgeDocument/projectChanged': {
      if (
        action.projectId !== null &&
        !state.projects.some((project) => project.id === action.projectId)
      ) {
        throw new Error('Cannot link a Knowledge document to a missing Project')
      }

      return {
        ...state,
        knowledgeDocuments: (state.knowledgeDocuments ?? []).map((document) => {
          if (document.id !== action.documentId) {
            return document
          }

          return action.projectId === null
            ? unlinkKnowledgeDocumentFromProject(document)
            : linkKnowledgeDocumentToProject(document, action.projectId)
        }),
      }
    }

    case 'knowledgeDocument/sourceOfTruthChanged':
      return {
        ...state,
        knowledgeDocuments: (state.knowledgeDocuments ?? []).map((document) =>
          document.id === action.documentId
            ? setKnowledgeDocumentSourceOfTruth(
                document,
                action.sourceOfTruth,
              )
            : document,
        ),
      }

    case 'knowledgeDocument/deleted': {
      if (state.knowledgeDocuments === undefined) {
        return state
      }

      const knowledgeDocuments = state.knowledgeDocuments.filter(
        (document) => document.id !== action.documentId,
      )
      const next = { ...state }

      if (knowledgeDocuments.length === 0) {
        delete next.knowledgeDocuments
      } else {
        next.knowledgeDocuments = knowledgeDocuments
      }

      return next
    }

    case 'automation/added': {
      validateAutomation(action.automation)

      if (
        (state.automations ?? []).some(
          (automation) => automation.id === action.automation.id,
        )
      ) {
        throw new Error('Automation id must be unique')
      }

      return {
        ...state,
        automations: [...(state.automations ?? []), action.automation],
      }
    }

    case 'automation/nameChanged':
      return {
        ...state,
        automations: (state.automations ?? []).map((automation) =>
          automation.id === action.automationId
            ? renameAutomation(automation, action.name)
            : automation,
        ),
      }

    case 'automation/enabledChanged':
      return {
        ...state,
        automations: (state.automations ?? []).map((automation) =>
          automation.id === action.automationId
            ? setAutomationEnabled(automation, action.enabled)
            : automation,
        ),
      }

    case 'automation/triggerChanged':
      return {
        ...state,
        automations: (state.automations ?? []).map((automation) =>
          automation.id === action.automationId
            ? setAutomationTrigger(automation, action.trigger)
            : automation,
        ),
      }

    case 'automation/conditionsChanged':
      return {
        ...state,
        automations: (state.automations ?? []).map((automation) =>
          automation.id === action.automationId
            ? setAutomationConditions(automation, action.conditions)
            : automation,
        ),
      }

    case 'automation/actionsChanged':
      return {
        ...state,
        automations: (state.automations ?? []).map((automation) =>
          automation.id === action.automationId
            ? setAutomationActions(automation, action.actions)
            : automation,
        ),
      }

    case 'automation/deleted': {
      if (state.automations === undefined) {
        return state
      }

      const automations = state.automations.filter(
        (automation) => automation.id !== action.automationId,
      )
      const next = { ...state }

      if (automations.length === 0) {
        delete next.automations
      } else {
        next.automations = automations
      }

      return next
    }

    case 'goal/added': {
      validateGoal(action.goal)

      if (
        (action.goal.linkedTaskIds ?? []).some(
          (taskId) => !state.tasks.some((task) => task.id === taskId),
        )
      ) {
        throw new Error('Cannot add a Goal linked to a missing Task')
      }

      if (
        (state.goals ?? []).some(
          (goal) => goal.id === action.goal.id,
        )
      ) {
        throw new Error('Goal id must be unique')
      }

      return {
        ...state,
        goals: [...(state.goals ?? []), action.goal],
      }
    }

    case 'goal/nameChanged':
      return {
        ...state,
        goals: (state.goals ?? []).map((goal) =>
          goal.id === action.goalId
            ? renameGoal(goal, action.name)
            : goal,
        ),
      }

    case 'goal/descriptionChanged':
      return {
        ...state,
        goals: (state.goals ?? []).map((goal) =>
          goal.id === action.goalId
            ? setGoalDescription(goal, action.description)
            : goal,
        ),
      }

    case 'goal/targetTypeChanged':
      return {
        ...state,
        goals: (state.goals ?? []).map((goal) =>
          goal.id === action.goalId
            ? setGoalTargetType(goal, action.targetType)
            : goal,
        ),
      }

    case 'goal/valuesChanged':
      return {
        ...state,
        goals: (state.goals ?? []).map((goal) =>
          goal.id === action.goalId
            ? setGoalValues(goal, action.targetValue, action.currentValue)
            : goal,
        ),
      }

    case 'goal/taskLinked': {
      if (!(state.goals ?? []).some((goal) => goal.id === action.goalId)) {
        throw new Error('Cannot link a Task to a missing Goal')
      }
      if (!state.tasks.some((task) => task.id === action.taskId)) {
        throw new Error('Cannot link a missing Task to a Goal')
      }
      return {
        ...state,
        goals: (state.goals ?? []).map((goal) =>
          goal.id === action.goalId ? linkGoalTask(goal, action.taskId) : goal,
        ),
      }
    }

    case 'goal/taskUnlinked': {
      if (!(state.goals ?? []).some((goal) => goal.id === action.goalId)) {
        throw new Error('Cannot unlink a Task from a missing Goal')
      }
      if (!state.tasks.some((task) => task.id === action.taskId)) {
        throw new Error('Cannot unlink a missing Task from a Goal')
      }
      return {
        ...state,
        goals: (state.goals ?? []).map((goal) =>
          goal.id === action.goalId ? unlinkGoalTask(goal, action.taskId) : goal,
        ),
      }
    }

    case 'goal/deleted': {
      if (state.goals === undefined) {
        return state
      }

      const goals = state.goals.filter(
        (goal) => goal.id !== action.goalId,
      )
      const next = { ...state }

      if (goals.length === 0) {
        delete next.goals
      } else {
        next.goals = goals
      }

      return next
    }

    case 'area/added':
      return {
        ...state,
        areas: [...(state.areas ?? []), action.area],
      }

    case 'area/nameChanged':
      return {
        ...state,
        areas: (state.areas ?? []).map((area) =>
          area.id === action.areaId ? renameArea(area, action.name) : area,
        ),
      }

    case 'area/moved':
      return {
        ...state,
        areas: moveItemWithinGroup(
          state.areas ?? [],
          action.areaId,
          action.direction,
          () => true,
        ),
      }

    case 'area/deleted':
      return {
        ...state,
        areas: (state.areas ?? []).filter((area) => area.id !== action.areaId),
        projects: state.projects.map((project) =>
          project.areaId === action.areaId
            ? moveProjectToArea(project, null)
            : project,
        ),
      }

    case 'customField/added':
      return {
        ...state,
        customFields: [...(state.customFields ?? []), action.field],
      }

    case 'customField/nameChanged':
      return {
        ...state,
        customFields: (state.customFields ?? []).map((field) =>
          field.id === action.fieldId
            ? renameCustomField(field, action.name)
            : field,
        ),
      }

    case 'customField/typeChanged': {
      const target = (state.customFields ?? []).find(
        (field) => field.id === action.fieldId,
      )

      if (!target) {
        throw new Error('Cannot change type of a missing custom field')
      }

      if (target.type === action.nextType) {
        return state
      }

      const migrated = migrateCustomFieldType(target, action.nextType)
      const remainsFormulaOperand =
        action.nextType === 'number' || action.nextType === 'formula'
      const customFields = (state.customFields ?? []).map((field) => {
        if (field.id === action.fieldId) {
          return migrated
        }

        if (
          remainsFormulaOperand ||
          field.type !== 'formula' ||
          field.formula === undefined ||
          (field.formula.leftFieldId !== action.fieldId &&
            field.formula.rightFieldId !== action.fieldId)
        ) {
          return field
        }

        return clearCustomFieldFormula(field)
      })

      validateCustomFieldFormulaDependencies(customFields)

      return {
        ...state,
        customFields,
        tasks: state.tasks.map((task) => {
          if (task.customFieldValues?.[action.fieldId] === undefined) {
            return task
          }

          const customFieldValues = { ...task.customFieldValues }
          delete customFieldValues[action.fieldId]
          const updated = { ...task }

          if (Object.keys(customFieldValues).length === 0) {
            delete updated.customFieldValues
          } else {
            updated.customFieldValues = customFieldValues
          }

          return updated
        }),
      }
    }

    case 'customField/formulaChanged': {
      const target = (state.customFields ?? []).find(
        (field) => field.id === action.fieldId,
      )

      if (!target) {
        throw new Error('Cannot configure a missing custom field')
      }

      const updated = action.formula === null
        ? clearCustomFieldFormula(target)
        : configureCustomFieldFormula(target, action.formula)
      const customFields = (state.customFields ?? []).map((field) =>
        field.id === action.fieldId ? updated : field,
      )

      if (action.formula !== null) {
        validateCustomFieldFormulaDependencies(customFields)
      }

      return {
        ...state,
        customFields,
      }
    }

    case 'customField/optionAdded': {
      if (!(state.customFields ?? []).some((field) => field.id === action.fieldId)) {
        throw new Error('Cannot change options on a missing custom field')
      }

      return {
        ...state,
        customFields: (state.customFields ?? []).map((field) =>
          field.id === action.fieldId
            ? addCustomFieldOption(field, action.option)
            : field,
        ),
      }
    }

    case 'customField/optionNameChanged': {
      if (!(state.customFields ?? []).some((field) => field.id === action.fieldId)) {
        throw new Error('Cannot change options on a missing custom field')
      }

      return {
        ...state,
        customFields: (state.customFields ?? []).map((field) =>
          field.id === action.fieldId
            ? renameCustomFieldOption(field, action.optionId, action.name)
            : field,
        ),
      }
    }

    case 'customField/optionDeleted': {
      const field = (state.customFields ?? []).find(
        (candidate) => candidate.id === action.fieldId,
      )

      if (!field) {
        throw new Error('Cannot change options on a missing custom field')
      }

      const updatedField = deleteCustomFieldOption(field, action.optionId)

      return {
        ...state,
        customFields: (state.customFields ?? []).map((candidate) =>
          candidate.id === action.fieldId ? updatedField : candidate,
        ),
        tasks: state.tasks.map((task) => {
          if (task.customFieldValues?.[action.fieldId] !== action.optionId) {
            return task
          }

          const customFieldValues = { ...task.customFieldValues }
          delete customFieldValues[action.fieldId]
          const updatedTask = { ...task }

          if (Object.keys(customFieldValues).length === 0) {
            delete updatedTask.customFieldValues
          } else {
            updatedTask.customFieldValues = customFieldValues
          }

          return updatedTask
        }),
      }
    }

    case 'customField/deleted': {
      const customFields = (state.customFields ?? [])
        .filter((field) => field.id !== action.fieldId)
        .map((field) => {
          if (
            field.type !== 'formula' ||
            field.formula === undefined ||
            (field.formula.leftFieldId !== action.fieldId &&
              field.formula.rightFieldId !== action.fieldId)
          ) {
            return field
          }

          return clearCustomFieldFormula(field)
        })
      const next: WorkspaceState = {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.customFieldValues === undefined) {
            return task
          }

          const customFieldValues = { ...task.customFieldValues }
          delete customFieldValues[action.fieldId]
          const updated = { ...task }

          if (Object.keys(customFieldValues).length === 0) {
            delete updated.customFieldValues
          } else {
            updated.customFieldValues = customFieldValues
          }

          return updated
        }),
      }

      if (customFields.length === 0) {
        delete next.customFields
      } else {
        next.customFields = customFields
      }

      return next
    }

    case 'person/added':
      return {
        ...state,
        people: [...(state.people ?? []), action.person],
      }

    case 'person/nameChanged':
      return {
        ...state,
        people: (state.people ?? []).map((person) =>
          person.id === action.personId
            ? renamePerson(person, action.name)
            : person,
        ),
      }

    case 'person/deleted': {
      const people = (state.people ?? []).filter(
        (person) => person.id !== action.personId,
      )
      const next: WorkspaceState = {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.assigneeIds === undefined) {
            return task
          }

          const assigneeIds = task.assigneeIds.filter(
            (personId) => personId !== action.personId,
          )
          const updated = { ...task }

          if (assigneeIds.length === 0) {
            delete updated.assigneeIds
          } else {
            updated.assigneeIds = assigneeIds
          }

          return updated
        }),
      }

      if (people.length === 0) {
        delete next.people
      } else {
        next.people = people
      }

      return next
    }

    case 'tag/added':
      return {
        ...state,
        tags: [...(state.tags ?? []), action.tag],
      }

    case 'tag/nameChanged':
      return {
        ...state,
        tags: (state.tags ?? []).map((tag) =>
          tag.id === action.tagId ? renameTag(tag, action.name) : tag,
        ),
      }

    case 'tag/deleted': {
      const tags = (state.tags ?? []).filter(
        (tag) => tag.id !== action.tagId,
      )
      const next: WorkspaceState = {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.tagIds === undefined) {
            return task
          }

          const tagIds = task.tagIds.filter(
            (tagId) => tagId !== action.tagId,
          )
          const updated = { ...task }

          if (tagIds.length === 0) {
            delete updated.tagIds
          } else {
            updated.tagIds = tagIds
          }

          return updated
        }),
      }

      if (tags.length === 0) {
        delete next.tags
      } else {
        next.tags = tags
      }

      return next
    }
  }
}
