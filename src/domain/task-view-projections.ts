import type { Task, TaskStatus } from './task'
import type { TaskList } from './task-list'
import { createTaskBoardColumns } from './task-board'
import { createTaskCalendarSections } from './task-calendar'
import { groupTasks } from './task-group'

import type { TaskGroup } from './task-group'

import { createTaskTableRows } from './task-table'

import type { TaskTableRow } from './task-table'

import { createTaskTimelineItems } from './task-timeline'

import type { TaskTimelineItem } from './task-timeline'

import type { TaskViewMode } from './view-preferences'

type TaskEntry =
  | { type: 'task'; task: Task }
  | { type: 'group'; key: string; label: string }
  | { type: 'calendar-section'; key: string; label: string }
  | { type: 'board-column'; key: TaskStatus; count: number }

type TaskViewProjection =
  | { mode: 'table'; entries: Array<TaskEntry>; rows: Array<TaskTableRow> }
  | { mode: 'timeline'; entries: Array<TaskEntry>; items: Array<TaskTimelineItem> }
  | { mode: Exclude<TaskViewMode, 'table' | 'timeline'>; entries: Array<TaskEntry> }

function taskEntries(tasks: Array<Task>): Array<TaskEntry> {
  return tasks.map(task => ({ type: 'task', task }))
}

/** Project only the active view from the same filtered, ordered tasks. */
export function createTaskViewProjection(
  mode: TaskViewMode,
  tasks: Array<Task>,
  lists: Array<TaskList>,
  group: TaskGroup,
): TaskViewProjection {
  switch (mode) {
    case 'board':
      return { mode, entries: createTaskBoardColumns(tasks).flatMap(column => [
        { type: 'board-column', key: column.key, count: column.tasks.length },
        ...taskEntries(column.tasks),
      ]) }
    case 'calendar':
      return { mode, entries: createTaskCalendarSections(tasks).flatMap(section => [
        { type: 'calendar-section', key: section.key, label: section.label },
        ...taskEntries(section.tasks),
      ]) }
    case 'timeline': {
      const items = createTaskTimelineItems(tasks)
      return { mode, items, entries: taskEntries(items.map(item => item.task)) }
    }
    case 'table':
      return { mode, rows: createTaskTableRows(tasks, lists), entries: taskEntries(tasks) }
    case 'list':
      return { mode, entries: group === 'none' ? taskEntries(tasks) : groupTasks(tasks, group, lists).flatMap(bucket => [
        { type: 'group', key: bucket.key, label: bucket.label },
        ...taskEntries(bucket.tasks),
      ]) }
    case 'gantt':
      return { mode, entries: taskEntries(tasks) }
  }
}
