import { collectTaskSubtreeIds } from './task-hierarchy'
import { renameChecklistItem, setChecklistItemCompleted } from './checklist'
import { normalizeCustomFieldValueForDefinition } from './custom-field'
import { moveItemWithinGroup } from './manual-order'
import type { WorkspaceState, WorkspaceBaseAction } from './workspace-model'
import { removeGoalTaskLinksForDeletedTasks, updateTasks } from './workspace-reducer-helpers'
import { setTaskFieldValue, setTaskMembership } from './task'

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
    case 'task/customFieldValueChanged':
    case 'task/customFieldValueChangedBulk': {
      const single = action.type === 'task/customFieldValueChanged'
      if (single && !state.tasks.some(task => task.id === action.taskId)) {
        throw new Error('Cannot set a custom field on a missing task')
      }
      const field = (state.customFields ?? []).find(candidate => candidate.id === action.fieldId)
      if (!field) {
        throw new Error('Cannot set a missing custom field')
      }

      const value = action.value === null ? null : normalizeCustomFieldValueForDefinition(field, action.value)
      return updateTasks(state, single ? action.taskId : new Set(action.taskIds),
        task => setTaskFieldValue(task, action.fieldId, value))
    }

    case 'task/assigneeAdded':
    case 'task/assigneeRemoved':
    case 'task/assigneeChangedBulk': {
      const bulk = action.type === 'task/assigneeChangedBulk'
      const assigned = bulk ? action.assigned : action.type === 'task/assigneeAdded'
      if (action.type === 'task/assigneeAdded' && !state.tasks.some(task => task.id === action.taskId)) {
        throw new Error('Cannot assign a missing task')
      }
      if (assigned && !(state.people ?? []).some(person => person.id === action.personId)) {
        throw new Error('Cannot assign a missing person')
      }
      return updateTasks(state, bulk ? new Set(action.taskIds) : action.taskId,
        task => setTaskMembership(task, 'assigneeIds', action.personId, assigned))
    }

    case 'task/tagAdded':
    case 'task/tagRemoved':
    case 'task/tagChangedBulk': {
      const bulk = action.type === 'task/tagChangedBulk'
      const assigned = bulk ? action.assigned : action.type === 'task/tagAdded'
      if (action.type === 'task/tagAdded' && !state.tasks.some(task => task.id === action.taskId)) {
        throw new Error('Cannot tag a missing task')
      }
      if (assigned && !(state.tags ?? []).some(tag => tag.id === action.tagId)) {
        throw new Error('Cannot assign a missing tag')
      }
      return updateTasks(state, bulk ? new Set(action.taskIds) : action.taskId,
        task => setTaskMembership(task, 'tagIds', action.tagId, assigned))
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

    case 'task/deleted':
    case 'task/deletedBulk': {
      const roots = action.type === 'task/deleted' ? [action.taskId] : action.taskIds
      const deletedIds = collectTaskSubtreeIds(state.tasks, roots)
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
