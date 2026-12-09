import type { Task } from './task'
import type { TaskRelationship } from './task-relationship'
import {
  createTaskGanttResourceDateProjection,
  createTaskGanttResourcePlan,
} from './task-gantt-resource-plan'

/** Single derived resource view model; never changes persisted Task schedules. */
export function createTaskGanttResourceOverview(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
  nonWorkingDates: ReadonlyArray<string> = [],
  workingWeekdays: ReadonlyArray<number> = [1, 2, 3, 4, 5],
) {
  const plan = createTaskGanttResourcePlan(tasks, relationships, nonWorkingDates, workingWeekdays)
  const anchor = tasks
    .flatMap(task => task.startDate !== undefined && task.dueDate !== undefined ? [task.startDate] : [])
    .sort()[0]
  const forecast = anchor === undefined
    ? null
    : createTaskGanttResourceDateProjection(tasks, relationships, anchor, nonWorkingDates, workingWeekdays)
  return { plan, forecast }
}
