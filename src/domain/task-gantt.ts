import { setTaskDueDate, setTaskStartDate } from './task'

import type { Task } from './task'

import type { TaskRelationship } from './task-relationship'

export interface TaskGanttItem {
  task: Task
  startDate: string | null
  dueDate: string | null
  isScheduled: boolean
}

export function createTaskGanttItems(tasks: Array<Task>): Array<TaskGanttItem> {
  return tasks.map((task) => ({
    task,
    startDate: task.startDate ?? null,
    dueDate: task.dueDate ?? null,
    isScheduled: task.startDate !== undefined && task.dueDate !== undefined,
  }))
}

export type TaskGanttBaselineStatus = 'none' | 'unchanged' | 'changed' | 'unscheduled'

export function createTaskGanttBaselineComparison(task: Task): TaskGanttBaselineStatus {
  const baseline = task.ganttBaseline
  if (!baseline) {return 'none'}
  if (task.startDate === undefined || task.dueDate === undefined) {return 'unscheduled'}
  return task.startDate === baseline.startDate && task.dueDate === baseline.dueDate
    ? 'unchanged'
    : 'changed'
}

export interface TaskGanttDependencyEdge {
  relationshipId: string
  sourceTaskId: string
  targetTaskId: string
  sourceTitle: string
  targetTitle: string
  directionLabel: string
}

export function createTaskGanttDependencyEdges(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
): Array<TaskGanttDependencyEdge> {
  const taskById = new Map(tasks.map((task) => [task.id, task]))
  const edges: Array<TaskGanttDependencyEdge> = []

  for (const relationship of relationships) {
    if (relationship.type !== 'blocks') {
      continue
    }

    const sourceTask = taskById.get(relationship.sourceTaskId)
    const targetTask = taskById.get(relationship.targetTaskId)

    if (!sourceTask || !targetTask) {
      continue
    }

    edges.push({
      relationshipId: relationship.id,
      sourceTaskId: relationship.sourceTaskId,
      targetTaskId: relationship.targetTaskId,
      sourceTitle: sourceTask.title,
      targetTitle: targetTask.title,
      directionLabel: `${sourceTask.title} blocks ${targetTask.title}`,
    })
  }

  return edges
}

export interface TaskGanttScheduleChange {
  startDate: string
  dueDate: string
}

export function createTaskGanttScheduleChange(
  task: Task,
  startDate: string,
  dueDate: string,
): TaskGanttScheduleChange {
  const unscheduled = { ...task }
  delete unscheduled.startDate
  delete unscheduled.dueDate

  const withStart = setTaskStartDate(unscheduled, startDate)
  const scheduled = setTaskDueDate(withStart, dueDate)

  if (scheduled.startDate === undefined || scheduled.dueDate === undefined) {
    throw new Error('Gantt schedule did not retain both dates')
  }
  return { startDate: scheduled.startDate, dueDate: scheduled.dueDate }
}

/** Inclusive UTC calendar duration; milestones are zero-duration events. */
export function getTaskGanttDurationDays(task: Task): number | null {
  if (task.startDate === undefined || task.dueDate === undefined) {return null}
  if (task.isMilestone === true) {return 0}
  const start = Date.parse(`${task.startDate}T00:00:00.000Z`)
  const end = Date.parse(`${task.dueDate}T00:00:00.000Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error('Invalid Gantt Task date range')
  }
  return (end - start) / 86_400_000 + 1
}

export interface TaskGanttCriticalNode {
  taskId: string
  durationDays: number
  isMilestone: boolean
}

export interface TaskGanttCriticalGraph {
  nodes: Array<TaskGanttCriticalNode>
  edges: Array<{ sourceTaskId: string; targetTaskId: string }>
}

/** Projected graph includes only scheduled input Tasks and their `blocks` edges. */
export function createTaskGanttCriticalGraph(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
): TaskGanttCriticalGraph {
  const nodes: Array<TaskGanttCriticalNode> = []
  const ids = new Set<string>()
  for (const task of tasks) {
    if (ids.has(task.id)) {throw new Error('Duplicate Gantt Task ID')}
    ids.add(task.id)
    const durationDays = getTaskGanttDurationDays(task)
    if (durationDays !== null) {
      nodes.push({ taskId: task.id, durationDays, isMilestone: task.isMilestone === true })
    }
  }
  const scheduled = new Set(nodes.map((node) => node.taskId))
  const seenEdges = new Set<string>()
  const edges: TaskGanttCriticalGraph['edges'] = []
  for (const edge of relationships) {
    if (edge.type !== 'blocks' || !scheduled.has(edge.sourceTaskId) || !scheduled.has(edge.targetTaskId)) {
      continue
    }
    const key = `${edge.sourceTaskId}\u0000${edge.targetTaskId}`
    if (seenEdges.has(key)) {continue}
    seenEdges.add(key)
    edges.push({ sourceTaskId: edge.sourceTaskId, targetTaskId: edge.targetTaskId })
  }
  return { nodes, edges }
}

interface LinkedCriticalNode extends TaskGanttCriticalNode {
  predecessors: Array<LinkedCriticalNode>
  successors: Array<LinkedCriticalNode>
  remainingPredecessors: number
  earliestStart: number
  earliestFinish: number
  latestStart: number
  latestFinish: number
}

/** Link once; choose the first available root in input order for stable Kahn traversal. */
function orderCriticalGraph(graph: TaskGanttCriticalGraph) {
  const nodes: Array<LinkedCriticalNode> = graph.nodes.map(node => ({
    ...node, predecessors: [], successors: [], remainingPredecessors: 0,
    earliestStart: 0, earliestFinish: 0, latestStart: 0, latestFinish: 0,
  }))
  const byId = new Map(nodes.map(node => [node.taskId, node]))
  for (const edge of graph.edges) {
    const source = byId.get(edge.sourceTaskId)
    const target = byId.get(edge.targetTaskId)
    if (!source || !target) {throw new Error('Gantt edge references a missing node')}
    source.successors.push(target)
    target.predecessors.push(source)
    target.remainingPredecessors++
  }
  const ordered: Array<LinkedCriticalNode> = []
  while (ordered.length < nodes.length) {
    const next = nodes.find(node => node.remainingPredecessors === 0)
    if (!next) {throw new Error('Gantt dependency cycle')}
    next.remainingPredecessors = -1
    ordered.push(next)
    for (const successor of next.successors) {successor.remainingPredecessors--}
  }
  return { nodes, ordered }
}

export function orderTaskGanttCriticalGraph(graph: TaskGanttCriticalGraph): Array<string> {
  return orderCriticalGraph(graph).ordered.map(node => node.taskId)
}

export function createTaskGanttCriticalOrder(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
): Array<string> {
  return orderTaskGanttCriticalGraph(createTaskGanttCriticalGraph(tasks, relationships))
}

export interface TaskGanttEarliestOffset {
  taskId: string
  earliestStart: number
  earliestFinish: number
}

/** Offsets measure logical finish-to-start dependencies, not wall-clock dates. */
export function createTaskGanttEarliestOffsets(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
): Array<TaskGanttEarliestOffset> {
  const { nodes } = calculateEarliestOffsets(createTaskGanttCriticalGraph(tasks, relationships))
  return nodes.map(({ taskId, earliestStart, earliestFinish }) => ({ taskId, earliestStart, earliestFinish }))
}

function calculateEarliestOffsets(graph: TaskGanttCriticalGraph) {
  const { ordered, nodes } = orderCriticalGraph(graph)
  let durationDays = 0
  for (const node of ordered) {
    node.earliestStart = node.predecessors.reduce((maximum, predecessor) => Math.max(maximum, predecessor.earliestFinish), 0)
    node.earliestFinish = node.earliestStart + node.durationDays
    durationDays = Math.max(durationDays, node.earliestFinish)
  }
  return { ordered, nodes, durationDays }
}

export interface TaskGanttCriticalPathRow extends TaskGanttEarliestOffset {
  durationDays: number
  latestStart: number
  latestFinish: number
  slackDays: number
  isCritical: boolean
  isMilestone: boolean
}

export interface TaskGanttCriticalPath {
  durationDays: number
  rows: Array<TaskGanttCriticalPathRow>
  criticalTaskIds: Array<string>
}

/** Pure dependency-duration analysis; deliberately ignores resource limits and calendar gaps. */
export function createTaskGanttCriticalPath(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
): TaskGanttCriticalPath {
  return calculateCriticalPath(createTaskGanttCriticalGraph(tasks, relationships))
}

function calculateCriticalPath(graph: TaskGanttCriticalGraph): TaskGanttCriticalPath {
  const { nodes, ordered, durationDays } = calculateEarliestOffsets(graph)
  for (const node of ordered.reverse()) {
    node.latestFinish = node.successors.reduce((minimum, successor) => Math.min(minimum, successor.latestStart), durationDays)
    node.latestStart = node.latestFinish - node.durationDays
  }
  const rows = nodes.map((node): TaskGanttCriticalPathRow => {
    const slackDays = node.latestStart - node.earliestStart
    return {
      taskId: node.taskId, durationDays: node.durationDays, isMilestone: node.isMilestone,
      earliestStart: node.earliestStart, earliestFinish: node.earliestFinish,
      latestStart: node.latestStart, latestFinish: node.latestFinish,
      slackDays, isCritical: slackDays === 0,
    }
  })
  return { durationDays, rows, criticalTaskIds: rows.flatMap(row => row.isCritical ? [row.taskId] : []) }
}

export interface TaskGanttScheduleConflict {
  sourceTaskId: string
  targetTaskId: string
  sourceFinishDate: string
  targetStartDate: string
}

/** A Finish-to-Start link requires the successor to begin after an ordinary Task finishes.
 * A zero-day milestone may hand off to its successor on the same calendar date. */
export function createTaskGanttScheduleConflicts(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
): Array<TaskGanttScheduleConflict> {
  const scheduled = new Map(
    tasks.flatMap(task => task.startDate !== undefined && task.dueDate !== undefined
      ? [[task.id, { id: task.id, startDate: task.startDate, dueDate: task.dueDate, isMilestone: task.isMilestone }] as const]
      : []),
  )
  const seen = new Set<string>()
  const conflicts: Array<TaskGanttScheduleConflict> = []
  for (const relationship of relationships) {
    if (relationship.type !== 'blocks') {continue}
    const source = scheduled.get(relationship.sourceTaskId)
    const target = scheduled.get(relationship.targetTaskId)
    if (!source || !target) {continue}
    const key = `${source.id}\u0000${target.id}`
    if (seen.has(key)) {continue}
    seen.add(key)
    const sourceFinishDate = source.dueDate
    const targetStartDate = target.startDate
    if (sourceFinishDate < targetStartDate || (source.isMilestone && sourceFinishDate === targetStartDate)) {
      continue
    }
    conflicts.push({ sourceTaskId: source.id, targetTaskId: target.id, sourceFinishDate, targetStartDate })
  }
  return conflicts
}

/** Inclusive Monday-Friday UTC duration; milestones remain zero-day events. */
export function countTaskGanttWorkingDays(
  task: Task,
  nonWorkingDates: ReadonlyArray<string> = [],
  workingWeekdays: ReadonlyArray<number> = [1, 2, 3, 4, 5],
): number | null {
  const exceptions = new Set(normalizeTaskGanttNonWorkingDates(nonWorkingDates))
  const workingDays = new Set(normalizeTaskGanttWorkingWeekdays(workingWeekdays))
  if (task.startDate === undefined || task.dueDate === undefined) {return null}
  if (task.isMilestone === true) {return 0}
  const start = Date.parse(`${task.startDate}T00:00:00.000Z`)
  const end = Date.parse(`${task.dueDate}T00:00:00.000Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error('Invalid Gantt Task date range')
  }
  let days = 0
  for (let instant = start; instant <= end; instant += 86_400_000) {
    const date = new Date(instant)
    const weekday = date.getUTCDay()
    if (workingDays.has(weekday) &&
      !exceptions.has(date.toISOString().slice(0, 10))) {days++}
  }
  return days
}

/** Scheduled `blocks` graph with logical durations measured in working days. */
export function createTaskGanttWorkingGraph(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
  nonWorkingDates: ReadonlyArray<string> = [],
  workingWeekdays: ReadonlyArray<number> = [1, 2, 3, 4, 5],
): TaskGanttCriticalGraph {
  const projected = createTaskGanttCriticalGraph(tasks, relationships)
  const byId = new Map(tasks.map((task) => [task.id, task] as const))
  return {
    edges: projected.edges,
    nodes: projected.nodes.map(node => {
      const task = byId.get(node.taskId)
      if (!task) {throw new Error('Missing scheduled Gantt Task')}
      const durationDays = countTaskGanttWorkingDays(task, nonWorkingDates, workingWeekdays)
      if (durationDays === null) {throw new Error('Missing Gantt Task date range')}
      return { ...node, durationDays }
    }),
  }
}

/** Logical critical path using Monday-Friday Task durations, optionally excluding dates. */
export function createTaskGanttWorkingCriticalPath(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
  nonWorkingDates: ReadonlyArray<string> = [],
  workingWeekdays: ReadonlyArray<number> = [1, 2, 3, 4, 5],
): TaskGanttCriticalPath {
  return calculateCriticalPath(createTaskGanttWorkingGraph(tasks, relationships, nonWorkingDates, workingWeekdays))
}

/** Normalize user-provided non-working dates without modifying their input order. */
export function normalizeTaskGanttNonWorkingDates(dates: ReadonlyArray<string>): Array<string> {
  const unique = new Set<string>()
  for (const day of dates) {
    const parsed = Date.parse(`${day}T00:00:00.000Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(parsed) ||
      new Date(parsed).toISOString().slice(0, 10) !== day) {
      throw new Error('Invalid Gantt non-working date')
    }
    unique.add(day)
  }
  return [...unique].sort()
}


/** UTC weekday numbers: Sunday=0 through Saturday=6. At least one working day is required. */
export function normalizeTaskGanttWorkingWeekdays(weekdays: ReadonlyArray<number>): Array<number> {
  if (weekdays.length === 0 || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('Invalid Gantt working weekdays')
  }
  return [...new Set(weekdays)].sort((a, b) => a - b)
}

/** Map a nonnegative logical working-day offset to an inclusive UTC calendar date.
 * Offset zero is the first available working day on or after the anchor. */
export function shiftTaskGanttWorkingDate(
  anchor: string,
  workingOffset: number,
  nonWorkingDates: ReadonlyArray<string> = [],
  workingWeekdays: ReadonlyArray<number> = [1, 2, 3, 4, 5],
): string {
  const instant = Date.parse(`${anchor}T00:00:00.000Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor) || !Number.isFinite(instant) ||
      new Date(instant).toISOString().slice(0, 10) !== anchor) {
    throw new Error('Invalid Gantt anchor date')
  }
  if (!Number.isSafeInteger(workingOffset) || workingOffset < 0) {
    throw new Error('Invalid Gantt working offset')
  }
  const excluded = new Set(normalizeTaskGanttNonWorkingDates(nonWorkingDates))
  const weekdays = new Set(normalizeTaskGanttWorkingWeekdays(workingWeekdays))
  const date = new Date(instant)
  const anchorIsWorking = weekdays.has(date.getUTCDay()) && !excluded.has(anchor)
  let remaining = anchorIsWorking ? workingOffset : Math.max(0, workingOffset - 1)
  while (true) {
    const day = date.toISOString().slice(0, 10)
    if (weekdays.has(date.getUTCDay()) && !excluded.has(day)) {
      if (remaining === 0) {return day}
      remaining--
    }
    date.setUTCDate(date.getUTCDate() + 1)
    if (!Number.isFinite(date.getTime())) {throw new Error('Gantt working date out of range')}
  }
}

export interface TaskGanttWorkingDateRow {
  taskId: string
  isMilestone: boolean
  earliestStartDate: string
  earliestFinishDate: string
  latestStartDate: string
  latestFinishDate: string
}

export interface TaskGanttWorkingDateProjection {
  rows: Array<TaskGanttWorkingDateRow>
}

/** Derived logical working-day dates, anchored independently from stored schedules. */
export function createTaskGanttWorkingDateProjection(
  tasks: ReadonlyArray<Task>,
  relationships: ReadonlyArray<TaskRelationship>,
  anchor: string,
  nonWorkingDates: ReadonlyArray<string> = [],
  workingWeekdays: ReadonlyArray<number> = [1, 2, 3, 4, 5],
): TaskGanttWorkingDateProjection {
  const path = createTaskGanttWorkingCriticalPath(tasks, relationships, nonWorkingDates, workingWeekdays)
  const firstWorkingDate = shiftTaskGanttWorkingDate(anchor, 0, nonWorkingDates, workingWeekdays)
  const projectDate = (offset: number) =>
    shiftTaskGanttWorkingDate(firstWorkingDate, offset, nonWorkingDates, workingWeekdays)
  return {
    rows: path.rows.map((row) => ({
      taskId: row.taskId,
      isMilestone: row.isMilestone,
      earliestStartDate: projectDate(row.earliestStart),
      earliestFinishDate: projectDate(Math.max(row.earliestStart, row.earliestFinish - 1)),
      latestStartDate: projectDate(row.latestStart),
      latestFinishDate: projectDate(Math.max(row.latestStart, row.latestFinish - 1)),
    })),
  }
}
