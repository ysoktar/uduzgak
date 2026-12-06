import { useState } from 'react'
import {
  createTaskGanttCriticalPath,
  createTaskGanttWorkingCriticalPath,
  normalizeTaskGanttNonWorkingDates,
} from './domain/task-gantt'
import type { Project } from './domain/project'
import type { Task } from './domain/task'
import type { TaskRelationship } from './domain/task-relationship'
import type { ViewPreferences } from './domain/view-preferences'
import type { GanttViewControlsProps } from './GanttViewControls'
import { errorMessage } from './workspace-ui-error'

type ScheduleDraft = { startDate: string; dueDate: string }

interface GanttInteractionOptions {
  preferences: ViewPreferences
  updatePreferences: (patch: Partial<ViewPreferences>) => void
  onError: (error: string | null) => void
  onChangeSchedule?: (taskId: string, startDate: string, dueDate: string) => void | boolean
  visibleProjects: Array<Project>
  visibleTasks: Array<Task>
  relationships: Array<TaskRelationship>
  onSelect: (ids: Array<string>) => void
}

export function useGanttInteraction({
  preferences, updatePreferences, onError, onChangeSchedule,
  visibleProjects, visibleTasks, relationships, onSelect,
}: GanttInteractionOptions) {
  const [drafts, setDrafts] = useState<Record<string, ScheduleDraft>>({})
  const [criticalOnly, setCriticalOnly] = useState(false)
  const [showLogicalOffsets, setShowLogicalOffsets] = useState(false)
  const [showWorkingDays, setShowWorkingDays] = useState(false)
  const [showProjectedDates, setShowProjectedDates] = useState(false)
  const [workingCriticalOnly, setWorkingCriticalOnly] = useState(false)
  const [nonWorkingDateDraft, setNonWorkingDateDraft] = useState('')
  const sundayThursday = preferences.ganttWorkingWeek === 'sun-thu'
  const nonWorkingDates = preferences.ganttNonWorkingDates ?? []
  const workingWeekdays = sundayThursday ? [0, 1, 2, 3, 4] : [1, 2, 3, 4, 5]

  function selectCritical(workingDays: boolean) {
    onSelect(visibleProjects.flatMap(project => {
      const tasks = visibleTasks.filter(task => task.projectId === project.id)
      return workingDays
        ? createTaskGanttWorkingCriticalPath(tasks, relationships, nonWorkingDates, workingWeekdays).criticalTaskIds
        : createTaskGanttCriticalPath(tasks, relationships).criticalTaskIds
    }))
  }

  function defaultDraft(task: Task): ScheduleDraft {
    return { startDate: task.startDate ?? '', dueDate: task.dueDate ?? '' }
  }

  const controls: GanttViewControlsProps = {
    criticalOnly, showLogicalOffsets, showWorkingDays, showProjectedDates,
    sundayThursday, workingCriticalOnly, nonWorkingDateDraft, nonWorkingDates,
    onToggleCritical() {
      setCriticalOnly(current => !current)
      setWorkingCriticalOnly(false)
    },
    onToggleLogicalOffsets: () => setShowLogicalOffsets(current => !current),
    onToggleWorkingDays() {
      setShowWorkingDays(current => !current)
      setWorkingCriticalOnly(false)
    },
    onToggleProjectedDates: () => setShowProjectedDates(current => !current),
    onToggleWorkweek: () => updatePreferences({ ganttWorkingWeek: sundayThursday ? 'mon-fri' : 'sun-thu' }),
    onDraftChange: setNonWorkingDateDraft,
    onAddNonWorkingDate() {
      try {
        const next = normalizeTaskGanttNonWorkingDates([...nonWorkingDates, nonWorkingDateDraft])
        updatePreferences({ ganttNonWorkingDates: next })
        setNonWorkingDateDraft('')
        onError(null)
      } catch (error) {
        onError(errorMessage(error))
      }
    },
    onRemoveNonWorkingDate: date => updatePreferences({ ganttNonWorkingDates: nonWorkingDates.filter(candidate => candidate !== date) }),
    onToggleWorkingCritical() {
      setWorkingCriticalOnly(current => !current)
      setCriticalOnly(false)
    },
    onSelectVisibleWorkingCritical: () => selectCritical(true),
    onSelectVisibleCritical: () => selectCritical(false),
  }

  return {
    controls,
    workingWeekdays,
    canSchedule: onChangeSchedule !== undefined,
    draft: (task: Task) => drafts[task.id] ?? defaultDraft(task),
    updateDraft(task: Task, patch: Partial<ScheduleDraft>) {
      setDrafts(current => ({
        ...current,
        [task.id]: { ...(current[task.id] ?? defaultDraft(task)), ...patch },
      }))
    },
    applySchedule(taskId: string, startDate: string, dueDate: string) {
      if (!onChangeSchedule) {return}
      try {
        if (onChangeSchedule(taskId, startDate, dueDate) === false) {return}
        onError(null)
      } catch (error) {
        onError(errorMessage(error))
      }
    },
  }
}

export type GanttInteraction = ReturnType<typeof useGanttInteraction>
