import type { Task } from './task'
import type { CustomFieldDefinition } from './custom-field'
import { filterTasks } from './task-filter'

import type { TaskFilter } from './task-filter'

import { sortTasks } from './task-sort'

import type { CustomFieldTaskSort, TaskSort } from './task-sort'

/** Apply Task visibility rules once, before ordering, without changing source data. */
export function selectVisibleTasks(
  tasks: Array<Task>,
  filter: TaskFilter,
  sort: TaskSort,
  customFields: Array<CustomFieldDefinition> = [],
  customFieldSort?: CustomFieldTaskSort,
): Array<Task> {
  return sortTasks(filterTasks(tasks, filter, customFields), sort, customFields, customFieldSort)
}
