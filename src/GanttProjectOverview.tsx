import { GanttResourceSummary } from './GanttResourceSummary'
import { GanttResourceDates } from './GanttResourceDates'
import { GanttCriticalSummary } from './GanttCriticalSummary'
import { GanttWorkingSummary } from './GanttWorkingSummary'
import type { GanttInteraction } from './GanttInteraction'
import type { Task } from './domain/task'
import type { TaskRelationship } from './domain/task-relationship'
import {
  createTaskGanttDependencyEdges, createTaskGanttItems, createTaskGanttBaselineComparison,
  createTaskGanttCriticalPath, createTaskGanttScheduleConflicts,
  createTaskGanttWorkingCriticalPath, createTaskGanttWorkingDateProjection,
} from './domain/task-gantt'
import { createTaskGanttResourceOverview } from './domain/task-gantt-resource-overview'
import { createTaskGanttOverviewSelection } from './domain/task-gantt-overview-selection'

export function GanttProjectOverview({ projectName, tasks, relationships, gantt, onChangeTaskMilestone, onCaptureTaskGanttBaseline }: {
  projectName: string
  tasks: Array<Task>
  relationships: Array<TaskRelationship>
  gantt: GanttInteraction
  onChangeTaskMilestone?: (taskId: string, isMilestone: boolean) => void
  onCaptureTaskGanttBaseline?: (taskId: string) => void
}) {
  const {
    criticalOnly: ganttOverviewCriticalOnly,
    workingCriticalOnly: ganttOverviewWorkingCriticalOnly,
    showLogicalOffsets: ganttShowLogicalOffsets,
    showWorkingDays: ganttShowWorkingDays,
    showProjectedDates: ganttShowProjectedWorkingDates,
    sundayThursday: ganttSundayThursdayWeek,
    nonWorkingDates: ganttNonWorkingDates,
  } = gantt.controls
  const ganttWorkingWeekdays = gantt.workingWeekdays
  const ganttItems = createTaskGanttItems(tasks)
  const ganttDependencyEdges = createTaskGanttDependencyEdges(
    tasks,
    relationships,
  )
  const ganttCriticalPath = createTaskGanttCriticalPath(tasks, relationships)
  const ganttCriticalRows = new Map(
    (ganttCriticalPath?.rows ?? []).map((row) => [row.taskId, row] as const),
  )
  const ganttWorkingPath = ganttShowWorkingDays
    ? createTaskGanttWorkingCriticalPath(tasks, relationships, ganttNonWorkingDates, ganttWorkingWeekdays)
    : null
  const ganttResourceOverview = createTaskGanttResourceOverview(tasks, relationships, ganttNonWorkingDates, ganttWorkingWeekdays)
  const ganttResourcePlan = ganttResourceOverview?.plan ?? null
  const ganttResourceRows = new Map((ganttResourcePlan?.rows ?? []).map(row => [row.taskId, row] as const))
  const ganttWorkingRows = new Map(
    (ganttWorkingPath?.rows ?? []).map((row) => [row.taskId, row] as const),
  )
  const ganttAnchorDate = tasks
    .filter((task) => task.startDate !== undefined && task.dueDate !== undefined)
    .map((task) => task.startDate!)
    .sort()[0]
  const ganttResourceForecast = ganttResourceOverview?.forecast ?? null
  const ganttResourceDatesByTask = new Map((ganttResourceForecast?.rows ?? []).map(row => [row.taskId, row] as const))
  const ganttProjectedWorkingDates = ganttShowWorkingDays && ganttShowProjectedWorkingDates && ganttAnchorDate
    ? createTaskGanttWorkingDateProjection(
        tasks, relationships, ganttAnchorDate, ganttNonWorkingDates, ganttWorkingWeekdays,
      )
    : null
  const ganttProjectedWorkingRows = new Map(
    (ganttProjectedWorkingDates?.rows ?? []).map((row) => [row.taskId, row] as const),
  )
  const { items: ganttOverviewItems, edges: ganttOverviewEdges } = createTaskGanttOverviewSelection(
    ganttItems,
    ganttDependencyEdges,
    new Set([...ganttCriticalRows.values()].flatMap(row => row.isCritical ? [row.taskId] : [])),
    new Set([...ganttWorkingRows.values()].flatMap(row => row.isCritical ? [row.taskId] : [])),
    ganttOverviewCriticalOnly,
    ganttOverviewWorkingCriticalOnly,
  )
  const ganttScheduleConflicts = createTaskGanttScheduleConflicts(tasks, relationships)
  const ganttTaskNames = new Map(tasks.map((task) => [task.id, task.title] as const))
  return (
    <>
      {ganttCriticalPath ? (
        <GanttCriticalSummary
          projectName={projectName}
          durationDays={ganttCriticalPath.durationDays}
          scheduledCount={ganttCriticalPath.rows.length}
        />
      ) : null}
      {ganttResourcePlan ? (
        <GanttResourceSummary
          projectName={projectName}
          plan={ganttResourcePlan}
          forecast={ganttResourceForecast}
        />
      ) : null}
      {ganttWorkingPath ? (
        <GanttWorkingSummary
          projectName={projectName}
          durationDays={ganttWorkingPath.durationDays}
          scheduledCount={ganttWorkingPath.rows.length}
          sundayThursday={ganttSundayThursdayWeek}
          excludedDateCount={ganttNonWorkingDates.length}
        />
      ) : null}
      <ol
        className="task-gantt-summary"
        aria-label={`Task Gantt for ${projectName}`}
      >
        {ganttOverviewItems.map((item) => {
          const criticalRow = ganttCriticalRows.get(item.task.id)
          const draft = gantt.draft(item.task)
          const resourceRow = ganttResourceRows.get(item.task.id)
          const workingRow = ganttWorkingRows.get(item.task.id)
          const projectedRow = ganttProjectedWorkingRows.get(item.task.id)

          return (
            <li
              key={item.task.id}
              className={criticalRow?.isCritical ? 'task-gantt-critical' : undefined}
              draggable={gantt.canSchedule}
              onDragStart={(event) =>
                event.dataTransfer.setData('text/plain', item.task.id)
              }
              aria-label={
                item.isScheduled
                  ? `${item.startDate} to ${item.dueDate} Gantt item ${item.task.title}`
                  : `Unscheduled Gantt item ${item.task.title}`
              }
            >
              <span>{item.task.title}</span>
              <GanttResourceDates taskTitle={item.task.title} dates={ganttResourceDatesByTask.get(item.task.id)} />
              {resourceRow && resourceRow.resourceWaitDays > 0 ? (
                <span aria-label={`Gantt resource wait for ${item.task.title}`}>
                  {resourceRow.resourceWaitDays} working days waiting for an assigned person
                </span>
              ) : null}
              {resourceRow ? (
                <span aria-label={`Gantt resource slot for ${item.task.title}`}>
                  {resourceRow.earliestStart}–{resourceRow.earliestFinish} logical working-day slots
                </span>
              ) : null}
              {criticalRow ? (
                <span aria-label={`Critical path status for ${item.task.title}`}>
                  {criticalRow.isCritical
                    ? 'Critical (0 days slack)'
                    : `Not critical (${criticalRow.slackDays} days slack)`}
                </span>
              ) : null}
              {workingRow ? (
                <span aria-label={`Gantt working-day status for ${item.task.title}`}>
                  {workingRow.isCritical
                    ? 'Critical (0 working days slack)'
                    : `Not critical (${workingRow.slackDays} working days slack)`}
                </span>
              ) : null}
              {projectedRow ? (
                <span aria-label={`Gantt projected working dates for ${item.task.title}`}>
                  {`Earliest ${projectedRow.earliestStartDate} to ${projectedRow.earliestFinishDate}; latest ${projectedRow.latestStartDate} to ${projectedRow.latestFinishDate} (derived, not saved)`}
                </span>
              ) : null}
              {ganttShowLogicalOffsets && criticalRow ? (
                <span aria-label={`Gantt logical offsets for ${item.task.title}`}>
                  {`Earliest ${criticalRow.earliestStart} to ${criticalRow.earliestFinish} days; latest ${criticalRow.latestStart} to ${criticalRow.latestFinish} days`}
                </span>
              ) : null}
              {item.task.isMilestone ? <span>Milestone</span> : null}
              {item.task.ganttBaseline ? (
                <span>Baseline {createTaskGanttBaselineComparison(item.task)}</span>
              ) : null}
              {onChangeTaskMilestone ? (
                <button
                  type="button"
                  onClick={() => onChangeTaskMilestone(item.task.id, !item.task.isMilestone)}
                >
                  {item.task.isMilestone ? `Unmark milestone ${item.task.title}` : `Mark milestone ${item.task.title}`}
                </button>
              ) : null}
              {onCaptureTaskGanttBaseline ? (
                <button
                  type="button"
                  disabled={!item.isScheduled}
                  onClick={() => onCaptureTaskGanttBaseline(item.task.id)}
                >
                  Capture Gantt baseline for {item.task.title}
                </button>
              ) : null}
              {item.isScheduled ? (
                <span>{item.startDate} to {item.dueDate}</span>
              ) : (
                <span>Unscheduled</span>
              )}
              {gantt.canSchedule ? (
                <span>
                  <label>
                    Gantt start for {item.task.title}
                    <input
                      type="date"
                      value={draft.startDate}
                      onChange={(event) =>
                        gantt.updateDraft(item.task, { startDate: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Gantt due for {item.task.title}
                    <input
                      type="date"
                      value={draft.dueDate}
                      onChange={(event) =>
                        gantt.updateDraft(item.task, { dueDate: event.target.value })
                      }
                    />
                  </label>
                  <span
                    aria-label={`Drop Gantt schedule for ${item.task.title}`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault()
                      if (
                        event.dataTransfer.getData('text/plain') !==
                        item.task.id
                      ) {
                        return
                      }
                      gantt.applySchedule(
                        item.task.id,
                        draft.startDate,
                        draft.dueDate,
                      )
                    }}
                  >
                    Drop schedule here
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      gantt.applySchedule(
                        item.task.id,
                        draft.startDate,
                        draft.dueDate,
                      )
                    }
                  >
                    Apply Gantt schedule for {item.task.title}
                  </button>
                </span>
              ) : null}
            </li>
          )
        })}
      </ol>
      {ganttOverviewEdges.length > 0 ? (
        <ol
          className="task-gantt-dependency-lines"
          aria-label={`Gantt dependencies for ${projectName}`}
        >
          {ganttOverviewEdges.map((edge) => (
            <li
              key={edge.relationshipId}
              className="task-gantt-dependency-line"
              aria-label={`Gantt dependency ${edge.directionLabel}`}
            >
              {edge.directionLabel}
            </li>
          ))}
        </ol>
      ) : null}
      {ganttScheduleConflicts.length > 0 ? (
        <div className="task-gantt-schedule-warning">
          <p>{`${ganttScheduleConflicts.length} Gantt dependency schedule conflict${ganttScheduleConflicts.length === 1 ? '' : 's'}`}</p>
          <ul aria-label={`Gantt schedule conflicts for ${projectName}`}>
            {ganttScheduleConflicts.map((conflict) => (
              <li key={`${conflict.sourceTaskId}-${conflict.targetTaskId}`}>
                {`${ganttTaskNames.get(conflict.sourceTaskId)} ends ${conflict.sourceFinishDate}; ${ganttTaskNames.get(conflict.targetTaskId)} starts ${conflict.targetStartDate}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  )
}
