import { moveItemWithinGroup, moveItemBeforePeer, moveItemAfterPeer } from './manual-order'
import {
  addTaskAttachment,
  addTaskTrackedMinutes,
  archiveTask,
  deleteTaskAttachment,
  deleteTaskTimeEntry,
  moveTaskToProject,
  renameTask,
  restoreTask,
  setTaskDescription,
  setTaskList,
  setTaskDueDate,
  setTaskRecurrence,
  setTaskTimeEstimate,
  startTaskTimer,
  stopTaskTimer,
  setTaskStartDate,
  setTaskMilestone,
  captureTaskGanttBaseline,
  type Task,
} from './task'
import type { WorkspaceState, WorkspaceBaseAction } from './workspace-model'
import { collectTaskSubtreeIds } from './workspace-reducer-helpers'

type reduceTaskLifecycleAction = Extract<
  WorkspaceBaseAction,
  { type:
    | 'task/added'
    | 'task/archived'
    | 'task/archivedBulk'
    | 'task/restored'
    | 'task/restoredBulk'
    | 'task/statusChanged'
    | 'task/recurringCompleted'
    | 'task/recurrenceChanged'
    | 'task/timeEstimateChanged'
    | 'task/timeTrackedManually'
    | 'task/timerStarted'
    | 'task/timerStopped'
    | 'task/timeEntryDeleted'
    | 'task/attachmentAdded'
    | 'task/attachmentDeleted'
    | 'task/statusChangedBulk'
    | 'task/titleChanged'
    | 'task/priorityChanged'
    | 'task/priorityChangedBulk'
    | 'task/ganttBaselineCaptured'
    | 'task/milestoneChanged'
    | 'task/startDateChanged'
    | 'task/startDateChangedBulk'
    | 'task/dueDateChanged'
    | 'task/dueDateChangedBulk'
    | 'task/descriptionChanged'
    | 'task/projectChanged'
    | 'task/projectChangedBulk'
    | 'task/listChanged'
    | 'task/listChangedBulk'
    | 'task/moved'
    | 'task/reordered'
  }
>

export function reduceTaskLifecycle(
  state: WorkspaceState,
  action: reduceTaskLifecycleAction,
): WorkspaceState {
  switch (action.type) {
    case 'task/added': {
      const projectExists = state.projects.some(
        (project) => project.id === action.task.projectId,
      )

      if (!projectExists) {
        throw new Error('Cannot add a task to a missing project')
      }

      if (action.task.parentTaskId !== undefined) {
        if (action.task.parentTaskId === action.task.id) {
          throw new Error('Cannot add a task as its own subtask')
        }

        const parent = state.tasks.find(
          (candidate) => candidate.id === action.task.parentTaskId,
        )

        if (!parent) {
          throw new Error('Cannot add a subtask to a missing parent task')
        }

        if (parent.projectId !== action.task.projectId) {
          throw new Error(
            'Cannot add a subtask to a parent from another project',
          )
        }
      }

      if (action.task.listId !== undefined) {
        const list = (state.lists ?? []).find(
          (candidate) => candidate.id === action.task.listId,
        )

        if (!list) {
          throw new Error('Cannot add a task to a missing list')
        }

        if (list.projectId !== action.task.projectId) {
          throw new Error('Cannot add a task to a list from another project')
        }
      }

      return {
        ...state,
        tasks: [...state.tasks, action.task],
      }
    }


    case 'task/archived': {
      const archivedIds = collectTaskSubtreeIds(state.tasks, action.taskId)

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          archivedIds.has(task.id)
            ? archiveTask(task, action.archivedAt)
            : task,
        ),
      }
    }

    case 'task/archivedBulk': {
      const archivedIds = new Set<string>()

      for (const taskId of action.taskIds) {
        for (const archivedId of collectTaskSubtreeIds(state.tasks, taskId)) {
          archivedIds.add(archivedId)
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          archivedIds.has(task.id)
            ? archiveTask(task, action.archivedAt)
            : task,
        ),
      }
    }

    case 'task/restored': {
      const restoredIds = collectTaskSubtreeIds(state.tasks, action.taskId)

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          restoredIds.has(task.id) ? restoreTask(task) : task,
        ),
      }
    }

    case 'task/restoredBulk': {
      const restoredIds = new Set<string>()

      for (const taskId of action.taskIds) {
        for (const restoredId of collectTaskSubtreeIds(state.tasks, taskId)) {
          restoredIds.add(restoredId)
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          restoredIds.has(task.id) ? restoreTask(task) : task,
        ),
      }
    }

    case 'task/statusChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? { ...task, status: action.status }
            : task,
        ),
      }

    case 'task/recurringCompleted':
      return {
        ...state,
        tasks: [
          ...state.tasks.map((task) =>
            task.id === action.taskId ? { ...task, status: 'done' as const } : task,
          ),
          action.occurrence,
        ],
      }

    case 'task/recurrenceChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? setTaskRecurrence(task, action.recurrence)
            : task,
        ),
      }

    case 'task/timeEstimateChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? setTaskTimeEstimate(task, action.estimateMinutes)
            : task,
        ),
      }

    case 'task/timeTrackedManually':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? addTaskTrackedMinutes(task, {
                id: action.entryId,
                minutes: action.minutes,
                now: action.now,
              })
            : task,
        ),
      }

    case 'task/timerStarted':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? startTaskTimer(task, action.startedAt)
            : task,
        ),
      }

    case 'task/timerStopped':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? stopTaskTimer(task, {
                id: action.entryId,
                stoppedAt: action.stoppedAt,
              })
            : task,
        ),
      }

    case 'task/timeEntryDeleted':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? deleteTaskTimeEntry(task, action.entryId)
            : task,
        ),
      }

    case 'task/attachmentAdded':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? addTaskAttachment(task, {
                id: action.attachmentId,
                name: action.name,
                sizeBytes: action.sizeBytes,
                mediaType: action.mediaType,
                now: action.now,
              })
            : task,
        ),
      }

    case 'task/attachmentDeleted':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? deleteTaskAttachment(task, action.attachmentId)
            : task,
        ),
      }

    case 'task/statusChangedBulk': {
      const taskIds = new Set(action.taskIds)

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          taskIds.has(task.id)
            ? { ...task, status: action.status }
            : task,
        ),
      }
    }

    case 'task/titleChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId ? renameTask(task, action.title) : task,
        ),
      }

    case 'task/priorityChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? { ...task, priority: action.priority }
            : task,
        ),
      }

    case 'task/priorityChangedBulk': {
      const taskIds = new Set(action.taskIds)

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          taskIds.has(task.id)
            ? { ...task, priority: action.priority }
            : task,
        ),
      }
    }

    case 'task/ganttBaselineCaptured':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? captureTaskGanttBaseline(task, action.capturedAt)
            : task,
        ),
      }

    case 'task/milestoneChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? setTaskMilestone(task, action.isMilestone)
            : task,
        ),
      }

    case 'task/startDateChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? setTaskStartDate(task, action.startDate)
            : task,
        ),
      }

    case 'task/startDateChangedBulk': {
      const taskIds = new Set(action.taskIds)
      const updates = new Map<string, Task>()

      for (const task of state.tasks) {
        if (taskIds.has(task.id)) {
          updates.set(task.id, setTaskStartDate(task, action.startDate))
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => updates.get(task.id) ?? task),
      }
    }

    case 'task/dueDateChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? setTaskDueDate(task, action.dueDate)
            : task,
        ),
      }

    case 'task/dueDateChangedBulk': {
      const taskIds = new Set(action.taskIds)
      const updates = new Map<string, Task>()

      for (const task of state.tasks) {
        if (taskIds.has(task.id)) {
          updates.set(task.id, setTaskDueDate(task, action.dueDate))
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => updates.get(task.id) ?? task),
      }
    }

    case 'task/descriptionChanged':
      return {
        ...state,
        tasks: state.tasks.map((task) =>
          task.id === action.taskId
            ? setTaskDescription(task, action.description)
            : task,
        ),
      }

    case 'task/projectChanged': {
      const projectExists = state.projects.some(
        (project) => project.id === action.projectId,
      )

      if (!projectExists) {
        throw new Error('Cannot move a task to a missing project')
      }

      const targetTask = state.tasks.find(
        (task) => task.id === action.taskId,
      )

      if (!targetTask) {
        return state
      }

      if (
        targetTask.parentTaskId !== undefined &&
        targetTask.projectId !== action.projectId
      ) {
        throw new Error(
          'Cannot move a subtask away from its parent project',
        )
      }

      const movedIds = new Set([targetTask.id])

      let changed = true
      while (changed) {
        changed = false

        for (const task of state.tasks) {
          if (
            task.parentTaskId !== undefined &&
            movedIds.has(task.parentTaskId) &&
            !movedIds.has(task.id)
          ) {
            movedIds.add(task.id)
            changed = true
          }
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (!movedIds.has(task.id)) {
            return task
          }

          const moved = moveTaskToProject(task, action.projectId)

          return task.projectId === action.projectId
            ? moved
            : setTaskList(moved, null)
        }),
      }
    }

    case 'task/projectChangedBulk': {
      const projectExists = state.projects.some(
        (project) => project.id === action.projectId,
      )

      if (!projectExists) {
        throw new Error('Cannot move tasks to a missing project')
      }

      const requested = new Set(action.taskIds)
      const movedIds = new Set<string>()

      for (const task of state.tasks) {
        if (!requested.has(task.id)) {
          continue
        }

        for (const movedId of collectTaskSubtreeIds(state.tasks, task.id)) {
          movedIds.add(movedId)
        }
      }

      for (const task of state.tasks) {
        if (
          !movedIds.has(task.id) ||
          task.parentTaskId === undefined ||
          movedIds.has(task.parentTaskId) ||
          task.projectId === action.projectId
        ) {
          continue
        }

        throw new Error(
          'Cannot move a subtask away from its parent project',
        )
      }

      return {
        ...state,
        tasks: state.tasks.map((task) => {
          if (!movedIds.has(task.id)) {
            return task
          }

          const moved = moveTaskToProject(task, action.projectId)

          return task.projectId === action.projectId
            ? moved
            : setTaskList(moved, null)
        }),
      }
    }

    case 'task/listChanged': {
      const task = state.tasks.find((candidate) => candidate.id === action.taskId)

      if (!task) {
        return state
      }

      if (action.listId !== null) {
        const list = (state.lists ?? []).find(
          (candidate) => candidate.id === action.listId,
        )

        if (!list) {
          throw new Error('Cannot assign a task to a missing list')
        }

        if (list.projectId !== task.projectId) {
          throw new Error('Cannot assign a task to a list from another project')
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((candidate) =>
          candidate.id === action.taskId
            ? setTaskList(candidate, action.listId)
            : candidate,
        ),
      }
    }

    case 'task/listChangedBulk': {
      const requested = new Set(action.taskIds)
      const list =
        action.listId === null
          ? undefined
          : (state.lists ?? []).find(
              (candidate) => candidate.id === action.listId,
            )

      if (action.listId !== null && !list) {
        throw new Error('Cannot assign tasks to a missing list')
      }

      if (list) {
        for (const task of state.tasks) {
          if (requested.has(task.id) && task.projectId !== list.projectId) {
            throw new Error(
              'Cannot assign tasks to a list from another project',
            )
          }
        }
      }

      return {
        ...state,
        tasks: state.tasks.map((task) =>
          requested.has(task.id)
            ? setTaskList(task, action.listId)
            : task,
        ),
      }
    }

    case 'task/moved':
      return {
        ...state,
        tasks: moveItemWithinGroup(
          state.tasks,
          action.taskId,
          action.direction,
          (candidate, target) =>
            candidate.projectId === target.projectId &&
            candidate.listId === target.listId &&
            candidate.parentTaskId === target.parentTaskId,
        ),
      }

    case 'task/reordered': {
      const sameScope = (candidate: Task, target: Task) =>
        candidate.projectId === target.projectId &&
        candidate.listId === target.listId &&
        candidate.parentTaskId === target.parentTaskId
      const source = state.tasks.find((task) => task.id === action.taskId)
      const destination = state.tasks.find((task) => task.id === action.targetTaskId)
      if (!source || !destination) {throw new Error('Cannot reorder a missing Task')}
      if (source.id === destination.id) {throw new Error('Cannot reorder a Task onto itself')}
      if (!sameScope(source, destination)) {
        throw new Error('Cannot reorder Tasks outside the same sibling group')
      }
      const reorder = action.placement === 'before' ? moveItemBeforePeer : moveItemAfterPeer
      return {
        ...state,
        tasks: reorder(state.tasks, action.taskId, action.targetTaskId, sameScope),
      }
    }
  }
}
