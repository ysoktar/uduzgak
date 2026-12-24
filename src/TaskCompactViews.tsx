import type { TaskTableRow } from './domain/task-table'
import type { TaskTimelineItem } from './domain/task-timeline'
import { TaskOpenButton } from './TaskWorkItem'

export interface RowInteraction {
  selectedTaskId?: string
  selectedTaskIds: ReadonlySet<string>
  onSelectTask: (taskId: string, selected: boolean) => void
  onOpenTask: (taskId: string) => void
}

export function TaskRowHeading({ taskId, title, interaction }: {
  taskId: string
  title: string
  interaction: RowInteraction
}) {
  return (
    <div className="task-row-heading">
      <label className="task-row-selection">
        <input type="checkbox" aria-label={`Select task ${title}`}
          checked={interaction.selectedTaskIds.has(taskId)}
          onChange={event => interaction.onSelectTask(taskId, event.target.checked)} />
      </label>
      <TaskOpenButton taskId={taskId} title={title}
        detailsOpen={interaction.selectedTaskId === taskId}
        onOpenDetails={() => interaction.onOpenTask(taskId)} />
    </div>
  )
}

export function TaskTableView({ projectName, rows, interaction }: {
  projectName: string
  rows: ReadonlyArray<TaskTableRow>
  interaction: RowInteraction
}) {
  return (
    <div className="task-table-scroll" role="region" aria-label={`Scrollable task table for ${projectName}`} tabIndex={0}>
      <table className="task-table" aria-label={`Task table for ${projectName}`}>
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col">Status</th>
            <th scope="col">Priority</th>
            <th scope="col">Due date</th>
            <th scope="col">List</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.taskId}>
              <td><TaskRowHeading taskId={row.taskId} title={row.title} interaction={interaction} /></td>
              <td><span className="task-tag" data-status={row.status}>{row.status}</span></td>
              <td><span className="task-tag" data-priority={row.priority}>{row.priority}</span></td>
              <td>{row.dueDate}</td>
              <td>{row.list}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TaskTimelineView({ projectName, items, interaction }: {
  projectName: string
  items: ReadonlyArray<TaskTimelineItem>
  interaction: RowInteraction
}) {
  return (
    <ol className="task-timeline" aria-label={`Task timeline for ${projectName}`}>
      {items.map(({ task, dueDateLabel }) => (
        <li key={task.id} data-status={task.status} aria-label={`${dueDateLabel} timeline item ${task.title}`}>
          {task.dueDate ? <time dateTime={task.dueDate}>{dueDateLabel}</time> : <span>{dueDateLabel}</span>}
          <TaskRowHeading taskId={task.id} title={task.title} interaction={interaction} />
          <span className="task-tag" data-status={task.status}>{task.status === 'todo' ? 'To do' : task.status === 'doing' ? 'Doing' : 'Done'}</span>
        </li>
      ))}
    </ol>
  )
}
