import { renameChecklistItem, setChecklistItemCompleted } from './checklist'
import { normalizeCustomFieldValueForDefinition } from './custom-field'
import { moveItemWithinGroup } from './manual-order'
import type { WorkspaceState, WorkspaceBaseAction } from './workspace-model'
import {
  collectTaskSubtreeIds,
  removeGoalTaskLinksForDeletedTasks,
} from './workspace-reducer-helpers'

type reduceTaskDetailsAction = Extract<
  WorkspaceBaseAction,
  { type:
    | 'task/customFieldValueChanged'
    | 'task/customFieldValueChangedBulk'
    | 'task/assigneeAdded'
    | 'task/assigneeRemoved'
    | 'task/assigneeChangedBulk'
    | 'task/tagAdded'
    | 'task/tagRemoved'
    | 'task/tagChangedBulk'
    | 'task/checklistItemAdded'
    | 'task/checklistItemTextChanged'
    | 'task/checklistItemCompletedChanged'
    | 'task/checklistItemMoved'
    | 'task/checklistItemDeleted'
    | 'task/deleted'
    | 'task/deletedBulk'
  }
>

export function reduceTaskDetails(
  state: WorkspaceState,
  action: reduceTaskDetailsAction,
): WorkspaceState {
  switch (action.type) {
    case 'task/customFieldValueChanged': {
      const targetTask = state.tasks.find(
        (task) => task.id === action.taskId,
      )

      if (!targetTask) {
        throw new Error('Cannot set a custom field on a missing task')
      }

      const field = (state.customFields ?? []).find(
        (candidate) => candidate.id === action.fieldId,
      )

      if (!field) {
        throw new Error('Cannot set a missing custom field')
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) {
            return task
          }

          const customFieldValues = {
            ...task.customFieldValues,
          }

          if (action.value === null) {
            delete customFieldValues[action.fieldId]
          } else {
            customFieldValues[action.fieldId] =
              normalizeCustomFieldValueForDefinition(field, action.value)
          }

          const next = { ...task }

          if (Object.keys(customFieldValues).length === 0) {
            delete next.customFieldValues
          } else {
            next.customFieldValues = customFieldValues
          }

          return next
        }),
      }
    }

    case 'task/customFieldValueChangedBulk': {
      const requested = new Set(action.taskIds)
      const field = (state.customFields ?? []).find(
        (candidate) => candidate.id === action.fieldId,
      )

      if (!field) {
        throw new Error('Cannot set a missing custom field')
      }


      const normalizedValue =
        action.value === null
          ? null
          : normalizeCustomFieldValueForDefinition(field, action.value)

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (!requested.has(task.id)) {
            return task
          }

          const customFieldValues = {
            ...task.customFieldValues,
          }

          if (normalizedValue === null) {
            delete customFieldValues[action.fieldId]
          } else {
            customFieldValues[action.fieldId] = normalizedValue
          }

          const next = { ...task }
          if (Object.keys(customFieldValues).length === 0) {
            delete next.customFieldValues
          } else {
            next.customFieldValues = customFieldValues
          }
          return next
        }),
      }
    }

    case 'task/assigneeAdded': {
      const taskExists = state.tasks.some(
        (task) => task.id === action.taskId,
      )

      if (!taskExists) {
        throw new Error('Cannot assign a missing task')
      }

      const personExists = (state.people ?? []).some(
        (person) => person.id === action.personId,
      )

      if (!personExists) {
        throw new Error('Cannot assign a missing person')
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) {
            return task
          }

          if ((task.assigneeIds ?? []).includes(action.personId)) {
            return task
          }

          return {
            ...task,
            assigneeIds: [
              ...(task.assigneeIds ?? []),
              action.personId,
            ],
          }
        }),
      }
    }

    case 'task/assigneeRemoved':
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (
            task.id !== action.taskId ||
            task.assigneeIds === undefined
          ) {
            return task
          }

          const assigneeIds = task.assigneeIds.filter(
            (personId) => personId !== action.personId,
          )
          const next = { ...task }

          if (assigneeIds.length === 0) {
            delete next.assigneeIds
          } else {
            next.assigneeIds = assigneeIds
          }

          return next
        }),
      }

    case 'task/assigneeChangedBulk': {
      const requested = new Set(action.taskIds)

      if (
        action.assigned &&
        !(state.people ?? []).some((person) => person.id === action.personId)
      ) {
        throw new Error('Cannot assign a missing person')
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (!requested.has(task.id)) {
            return task
          }

          const assigneeIds = new Set(task.assigneeIds ?? [])
          if (action.assigned) {
            assigneeIds.add(action.personId)
          } else {
            assigneeIds.delete(action.personId)
          }

          const next = { ...task }
          if (assigneeIds.size === 0) {
            delete next.assigneeIds
          } else {
            next.assigneeIds = [...assigneeIds]
          }
          return next
        }),
      }
    }

    case 'task/tagAdded': {
      const taskExists = state.tasks.some(
        (task) => task.id === action.taskId,
      )

      if (!taskExists) {
        throw new Error('Cannot tag a missing task')
      }

      const tagExists = (state.tags ?? []).some(
        (tag) => tag.id === action.tagId,
      )

      if (!tagExists) {
        throw new Error('Cannot assign a missing tag')
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId) {
            return task
          }

          if ((task.tagIds ?? []).includes(action.tagId)) {
            return task
          }

          return {
            ...task,
            tagIds: [...(task.tagIds ?? []), action.tagId],
          }
        }),
      }
    }

    case 'task/tagRemoved':
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId || task.tagIds === undefined) {
            return task
          }

          const tagIds = task.tagIds.filter(
            (tagId) => tagId !== action.tagId,
          )
          const next = { ...task }

          if (tagIds.length === 0) {
            delete next.tagIds
          } else {
            next.tagIds = tagIds
          }

          return next
        }),
      }

    case 'task/tagChangedBulk': {
      const requested = new Set(action.taskIds)

      if (
        action.assigned &&
        !(state.tags ?? []).some((tag) => tag.id === action.tagId)
      ) {
        throw new Error('Cannot assign a missing tag')
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (!requested.has(task.id)) {
            return task
          }

          const tagIds = new Set(task.tagIds ?? [])
          if (action.assigned) {
            tagIds.add(action.tagId)
          } else {
            tagIds.delete(action.tagId)
          }

          const next = { ...task }
          if (tagIds.size === 0) {
            delete next.tagIds
          } else {
            next.tagIds = [...tagIds]
          }
          return next
        }),
      }
    }

    case 'task/checklistItemAdded': {
      const target = state.tasks.find((task) => task.id === action.taskId)

      if (!target) {
        throw new Error('Cannot add a checklist item to a missing task')
      }

      if (
        (target.checklist ?? []).some(
          (item) => item.id === action.item.id,
        )
      ) {
        throw new Error('Cannot add a duplicate checklist item')
      }

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? {
                ...task,
                checklist: [...(task.checklist ?? []), action.item],
              }
            : task,
        ),
      }
    }

    case 'task/checklistItemTextChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? {
                ...task,
                checklist: (task.checklist ?? []).map((item) =>
                  item.id === action.itemId
                    ? renameChecklistItem(item, action.text)
                    : item,
                ),
              }
            : task,
        ),
      }

    case 'task/checklistItemCompletedChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? {
                ...task,
                checklist: (task.checklist ?? []).map((item) =>
                  item.id === action.itemId
                    ? setChecklistItemCompleted(
                        item,
                        action.completed,
                      )
                    : item,
                ),
              }
            : task,
        ),
      }

    case 'task/checklistItemMoved':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId && task.checklist !== undefined
            ? {
                ...task,
                checklist: moveItemWithinGroup(
                  task.checklist,
                  action.itemId,
                  action.direction,
                  () => true,
                ),
              }
            : task,
        ),
      }

    case 'task/checklistItemDeleted':
      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (task.id !== action.taskId || task.checklist === undefined) {
            return task
          }

          const checklist = task.checklist.filter(
            (item) => item.id !== action.itemId,
          )
          const next = { ...task }

          if (checklist.length === 0) {
            delete next.checklist
          } else {
            next.checklist = checklist
          }

          return next
        }),
      }

    case 'task/deleted': {
      const deletedIds = collectTaskSubtreeIds(state.tasks, action.taskId)

      const relationships = (state.relationships ?? []).filter(
        (relationship) =>
          !deletedIds.has(relationship.sourceTaskId) &&
          !deletedIds.has(relationship.targetTaskId),
      )
      const next: WorkspaceState = {
        ...state,
        tasks: state.tasks.filter((task) => !deletedIds.has(task.id)),
      }


      if (state.goals !== undefined) {
        next.goals = removeGoalTaskLinksForDeletedTasks(state.goals, deletedIds)
      }

      if (state.relationships !== undefined) {
        if (relationships.length === 0) {
          delete next.relationships
        } else {
          next.relationships = relationships
        }
      }

      return next
    }

    case 'task/deletedBulk': {
      const deletedIds = new Set<string>()

      for (const taskId of action.taskIds) {
        for (const deletedId of collectTaskSubtreeIds(state.tasks, taskId)) {
          deletedIds.add(deletedId)
        }
      }

      const relationships = (state.relationships ?? []).filter(
        (relationship) =>
          !deletedIds.has(relationship.sourceTaskId) &&
          !deletedIds.has(relationship.targetTaskId),
      )
      const next: WorkspaceState = {
        ...state,
        tasks: state.tasks.filter((task) => !deletedIds.has(task.id)),
      }

      if (state.goals !== undefined) {
        next.goals = removeGoalTaskLinksForDeletedTasks(state.goals, deletedIds)
      }

      if (state.relationships !== undefined) {
        if (relationships.length === 0) {
          delete next.relationships
        } else {
          next.relationships = relationships
        }
      }

      return next
    }
  }
}
