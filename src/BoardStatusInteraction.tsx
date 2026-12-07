import { useLayoutEffect, useRef, useState } from 'react'

import type { DragEvent, ReactNode } from 'react'

import type { TaskStatusTransition } from './application/task-status-transition'
import type { Task, TaskStatus } from './domain/task'
import { errorMessage } from './workspace-ui-error'

const dragType = 'application/x-uduzgak-board-task'
const labels: Record<TaskStatus, string> = { todo: 'To do', doing: 'Doing', done: 'Done' }

export const boardStatusLabel = (status: TaskStatus) => labels[status]

type ChangeStatus = (taskId: string, status: TaskStatus) => TaskStatusTransition | undefined

interface PendingUndo {
  taskId: string
  title: string
  previousStatus: TaskStatus
  reversal: NonNullable<TaskStatusTransition['undo']>
}

export function useBoardStatusInteraction(tasks: Array<Task>, changeStatus?: ChangeStatus) {
  const [message, setMessage] = useState('')
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null)
  const undo = pendingUndo?.reversal.available() ? pendingUndo : null
  const pendingFocus = useRef<string | null>(null)

  useLayoutEffect(() => {
    if (pendingFocus.current === null) {return}
    const target = document.getElementById(`task-status-${pendingFocus.current}`)
      ?? document.getElementById('task-search')
      ?? document.getElementById('workspace-content')
    pendingFocus.current = null
    target?.focus()
  })

  function move(task: Task, status: TaskStatus, source: 'drop' | 'button', keyboard = false) {
    if (task.status === status) {
      setMessage(`${task.title} is already in ${labels[status]}`)
      return
    }
    if (!changeStatus) {return}
    const result = changeStatus(task.id, status)
    if (!result) {
      setMessage(`Could not move ${task.title}`)
      return
    }
    setPendingUndo(result.undo ? {
      taskId: task.id,
      title: task.title,
      previousStatus: task.status,
      reversal: result.undo,
    } : null)
    setMessage(result.status !== status
      ? `${task.title} status is ${labels[result.status]} after automation`
      : source === 'drop'
        ? `Moved ${task.title} into ${status}`
        : `Moved ${task.title} to ${labels[status]}`)
    if (keyboard) {pendingFocus.current = task.id}
  }

  function drop(event: DragEvent, projectId: string, status: TaskStatus) {
    event.preventDefault()
    const id = event.dataTransfer.getData(dragType)
    if (!id) {
      setMessage('No task selected for Board drop')
      return
    }
    const task = tasks.find(candidate => candidate.id === id)
    if (!task) {
      setMessage('Task is no longer available for Board drop')
      return
    }
    if (task.projectId !== projectId) {
      setMessage('Cannot move tasks between project boards')
      return
    }
    move(task, status, 'drop')
  }

  function restore(keyboard: boolean) {
    if (!undo) {return}
    setPendingUndo(null)
    try {
      if (!undo.reversal.restore()) {
        setMessage('Board status change is no longer available to undo')
        return
      }
      setMessage(`Restored ${undo.title} to ${labels[undo.previousStatus]}`)
      if (keyboard) {pendingFocus.current = undo.taskId}
    } catch (error) {
      setMessage(errorMessage(error))
    }
  }

  function select(taskId: string, status: TaskStatus, restoreFocus = false) {
    const result = changeStatus?.(taskId, status)
    if (restoreFocus && result) {pendingFocus.current = taskId}
    setPendingUndo(null)
  }

  return { message, setMessage, undo, move, drop, restore, select }
}

type Interaction = ReturnType<typeof useBoardStatusInteraction>

export function BoardStatusFeedback({ interaction, showUndo }: {
  interaction: Interaction
  showUndo: boolean
}) {
  const { message, undo, restore, setMessage } = interaction
  return (
    <>
      <p role="status" aria-label="Board drag result" aria-live="polite" aria-atomic="true">{message}</p>
      {message ? (
        <button type="button" onClick={() => setMessage('')}>Dismiss Board status message</button>
      ) : null}
      {showUndo && undo ? (
        <button
          type="button"
          title={`Undo status change for ${undo.title} to ${labels[undo.previousStatus]}`}
          onClick={event => restore(event.detail === 0)}
        >Undo Board status change</button>
      ) : null}
    </>
  )
}

export function BoardStatusActions({ task, interaction }: { task: Task; interaction: Interaction }) {
  const quickTransitions: Array<TaskStatus> = task.status === 'todo'
    ? ['doing', 'done']
    : task.status === 'doing' ? ['done', 'todo'] : ['doing', 'todo']

  return (
    <div className="task-board-actions" role="group" aria-label={`Board status actions for ${task.title}`} aria-describedby={`board-keyboard-help-${task.projectId}`}>
      {quickTransitions.map(status => {
        const direct = (task.status === 'todo' && status === 'done') || (task.status === 'done' && status === 'todo')
        return (
          <button key={status} type="button"
            aria-label={`Move ${task.title}${direct ? ' directly' : ''} to ${labels[status]}`}
            onClick={event => interaction.move(task, status, 'button', event.detail === 0)}>
            To {labels[status]}
          </button>
        )
      })}
    </div>
  )
}

export function BoardColumn({ projectId, status, count, interaction, children }: {
  projectId: string
  status: TaskStatus
  count: number
  children: ReactNode
  interaction: Interaction
}) {
  const label = labels[status]
  return (
    <li
      className="task-board-column"
      aria-describedby={`board-keyboard-help-${projectId}`}
      aria-label={`Drop task into ${label}`}
      onDragOver={event => event.preventDefault()}
      onDrop={event => interaction.drop(event, projectId, status)}
    >
      <div className="task-board-heading" role="group" aria-label={`${label} Board column`}>
        <h3>{label}</h3>
        <span>{count} {count === 1 ? 'task' : 'tasks'}</span>
        {count === 0 ? <small>Drop a task here</small> : null}
      </div>
      <ul className="task-board-stack" aria-label={`${label} tasks`}>{children}</ul>
    </li>
  )
}

export function startBoardDrag(event: DragEvent, taskId: string) {
  event.dataTransfer.setData(dragType, taskId)
  event.dataTransfer.effectAllowed = 'move'
}
