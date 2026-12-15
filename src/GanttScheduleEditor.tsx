import { useState } from 'react'
import type { Task } from './domain/task'
import type { GanttInteraction } from './GanttInteraction'

export function GanttScheduleEditor({ task, gantt, onChangeTaskMilestone, onCaptureTaskGanttBaseline }: {
  task: Task
  gantt: GanttInteraction
  onChangeTaskMilestone?: (taskId: string, isMilestone: boolean) => void
  onCaptureTaskGanttBaseline?: (taskId: string) => void
}) {
  const savedStart = task.startDate ?? ''
  const savedDue = task.dueDate ?? ''
  const [draft, setDraft] = useState({ savedStart, savedDue, start: savedStart, due: savedDue })
  if (draft.savedStart !== savedStart || draft.savedDue !== savedDue) {
    setDraft({ savedStart, savedDue, start: savedStart, due: savedDue })
  }
  const { start, due } = draft
  return (
    <div className="gantt-schedule-editor">
      {gantt.canSchedule ? (
        <>
          <label>Gantt start for {task.title}<input type="date" value={start} onChange={event => setDraft({ ...draft, start: event.target.value })} /></label>
          <label>Gantt due for {task.title}<input type="date" value={due} onChange={event => setDraft({ ...draft, due: event.target.value })} /></label>
          <button type="button" onClick={() => gantt.applySchedule(task.id, start, due)}>Apply Gantt schedule for {task.title}</button>
        </>
      ) : null}
      {onChangeTaskMilestone ? (
        <button type="button" onClick={() => onChangeTaskMilestone(task.id, !task.isMilestone)}>
          {task.isMilestone ? 'Unmark' : 'Mark'} milestone {task.title}
        </button>
      ) : null}
      {onCaptureTaskGanttBaseline ? (
        <button type="button" disabled={!task.startDate || !task.dueDate}
          onClick={() => onCaptureTaskGanttBaseline(task.id)}>Capture Gantt baseline for {task.title}</button>
      ) : null}
    </div>
  )
}
