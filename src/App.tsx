import { TaskWorkItem } from './TaskWorkItem'
import type { TaskWorkItemCommands } from './TaskWorkItem'
import { WorkspaceProjectManagement } from './WorkspaceProjectManagement'
import type { ProjectManagementCommands } from './WorkspaceProjectManagement'
import { TaskDetailPanel } from './TaskDetailPanel'
import type { TaskDetailCommands } from './TaskDetailPanel'
import { WorkspaceTemplates } from './WorkspaceTemplates'
import type { WorkspaceTemplateCommands } from './WorkspaceTemplates'
import { ProjectCreator, TaskCreator, useWorkspaceHierarchyEditing } from './WorkspaceHierarchyEditing'
import type { WorkspaceHierarchyCommands } from './WorkspaceHierarchyEditing'
import { useTaskCustomFieldEditing } from './TaskCustomFieldEditing'
import type { TaskCustomFieldCommands } from './TaskCustomFieldEditing'
import { useTaskTimeEditing } from './TaskTimeEditing'
import type { TaskTimeCommands } from './TaskTimeEditing'
import { useTaskChecklistEditing } from './TaskChecklistEditing'
import type { TaskChecklistCommands } from './TaskChecklistEditing'
import { BulkTaskActions } from './BulkTaskActions'
import type { BulkTaskCommands } from './BulkTaskActions'
import { useTaskViewPreferences } from './useTaskViewPreferences'
import { useTaskBulkSelection } from './useTaskBulkSelection'
import { BoardColumn, BoardStatusFeedback, useBoardStatusInteraction } from './BoardStatusInteraction'
import type { TaskStatusTransition } from './application/task-status-transition'
import { WorkspaceMetadataPanels } from './WorkspaceMetadataPanels'
import type { WorkspaceMetadataCommands } from './WorkspaceMetadataPanels'
import { useTaskTextEditing } from './TaskTextEditing'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GanttViewControls } from './GanttViewControls'
import { WorkspaceProjectNavigation } from './WorkspaceProjectNavigation'
import { useGanttInteraction } from './GanttInteraction'
import { GanttProjectOverview } from './GanttProjectOverview'
import { createTaskViewProjection } from './domain/task-view-projections'
import { selectVisibleTasks } from './domain/visible-task-selection'
import { deriveWorkspaceTaskIndex, groupByProject } from './domain/workspace-task-view-index'
import { summarizeTasks } from './domain/task-summary'
import { collectTaskSubtreeIds } from './domain/task-hierarchy'
import { useTaskRelationshipEditing } from './TaskRelationshipEditing'
import type { TaskRelationshipCommands } from './TaskRelationshipEditing'
import { createDefaultViewPreferences, isTaskViewMode } from './domain/view-preferences'
import type { ViewPreferences } from './domain/view-preferences'
import type { Task, TaskStatus } from './domain/task'
import { selectValue, taskStatuses, taskPriorities } from './select-value'
import { describeTaskActivityEntry, emptyWorkspace } from './domain/workspace'
import type { WorkspaceState } from './domain/workspace'

export interface AppProps extends TaskWorkItemCommands, ProjectManagementCommands, TaskDetailCommands, TaskRelationshipCommands, WorkspaceTemplateCommands, WorkspaceHierarchyCommands, TaskCustomFieldCommands, BulkTaskCommands, TaskTimeCommands, TaskChecklistCommands, WorkspaceMetadataCommands {
  state?: WorkspaceState
  onRestoreProject?: (projectId: string) => void | boolean
  onRestoreTask?: (taskId: string) => void | boolean
  onRestoreTasks?: (taskIds: Array<string>) => void | boolean
  onRenameTask?: (taskId: string, title: string) => void | boolean
  onChangeTaskStatus?: (taskId: string, status: TaskStatus) => TaskStatusTransition | undefined
  onChangeTaskMilestone?: (taskId: string, isMilestone: boolean) => void | boolean
  onCaptureTaskGanttBaseline?: (taskId: string) => void | boolean
  onChangeTaskGanttSchedule?: (taskId: string, startDate: string, dueDate: string) => void | boolean
  onChangeTaskDescription?: (taskId: string, description: string | null) => void | boolean
  initialViewPreferences?: ViewPreferences
  onViewPreferencesChange?: (preferences: ViewPreferences) => void
}

export function App({
  state = emptyWorkspace,
  onCreateTaskRelationship,
  onDeleteTaskRelationship,
  onCreateCustomField,
  onRenameCustomField,
  onChangeCustomFieldType,
  onDeleteCustomField,
  onConfigureCustomFieldFormula,
  onAddCustomFieldOption,
  onRenameCustomFieldOption,
  onDeleteCustomFieldOption,
  onChangeTaskCustomFieldValue,
  onChangeTasksCustomFieldValue,
  onCreatePerson,
  onRenamePerson,
  onDeletePerson,
  onChangeTaskAssignee,
  onChangeTasksAssignee,
  onCreateTag,
  onRenameTag,
  onDeleteTag,
  onChangeTaskTag,
  onChangeTasksTag,
  onCreateArea,
  onRenameArea,
  onDeleteArea,
  onMoveArea,
  onChangeProjectArea,
  onCreateTaskList,
  onRenameTaskList,
  onDeleteTaskList,
  onMoveTaskList,
  onMoveTaskListBefore,
  onMoveTaskListAfter,
  onChangeTaskList,
  onChangeTasksList,
  onAddChecklistItem,
  onRenameChecklistItem,
  onChangeChecklistItemCompleted,
  onDeleteChecklistItem,
  onMoveChecklistItem,
  onMoveProject,
  onMoveProjectBefore,
  onMoveProjectAfter,
  onCreateProject,
  onSaveProjectTemplate,
  onCreateProjectFromTemplate,
  onDeleteProjectTemplate,
  onSaveTaskTemplate,
  onCreateTaskFromTemplate,
  onDeleteTaskTemplate,
  onArchiveProject,
  onRestoreProject,
  onRenameProject,
  onChangeProjectDescription,
  onCreateTask,
  onCreateSubtask,
  onDuplicateTask,
  onArchiveTask,
  onRestoreTask,
  onRestoreTasks,
  onDeleteProject,
  onRenameTask,
  onDeleteTask,
  onDeleteTasks,
  onMoveTask,
  onMoveTaskBefore,
  onMoveTaskAfter,
  onChangeTaskStatus,
  onChangeTaskRecurrence,
  onChangeTaskTimeEstimate,
  onAddTaskTrackedMinutes,
  onStartTaskTimer,
  onStopTaskTimer,
  onDeleteTaskTimeEntry,
  onAddTaskAttachment,
  onDeleteTaskAttachment,
  onChangeTasksStatus,
  onChangeTaskPriority,
  onChangeTasksPriority,
  onArchiveTasks,
  onChangeTaskStartDate,
  onChangeTasksStartDate,
  onChangeTaskDueDate,
  onChangeTasksDueDate,
  onChangeTaskGanttSchedule,
  onChangeTaskMilestone,
  onCaptureTaskGanttBaseline,
  onChangeTaskDescription,
  onChangeTaskProject,
  onChangeTasksProject,
  initialViewPreferences = createDefaultViewPreferences(),
  onViewPreferencesChange,
}: AppProps) {
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null)
  const [activityHistoryOpen, setActivityHistoryOpen] = useState(false)
  const [showTaskFilters, setShowTaskFilters] = useState(true)
  const taskSearchRef = useRef<HTMLInputElement>(null)
  const focusSearchOnOpen = useRef(false)
  useEffect(() => {
    if (showTaskFilters && focusSearchOnOpen.current) {
      focusSearchOnOpen.current = false
      taskSearchRef.current?.focus()
      taskSearchRef.current?.select()
    }
  }, [showTaskFilters])

  const focusTaskSearch = useCallback(() => {
    if (!showTaskFilters) {
      focusSearchOnOpen.current = true
      setShowTaskFilters(true)
    } else {
      taskSearchRef.current?.focus()
      taskSearchRef.current?.select()
    }
  }, [showTaskFilters])
  useEffect(() => {
    function handleTaskSearchShortcut(event: KeyboardEvent) {
      const target = event.target
      const appMain = document.getElementById('workspace-content')
      const appHeader = document.querySelector('.workspace-app-header')
      // oxlint-disable-next-line @nkzw/no-instanceof -- Same-document DOM event target must be narrowed before accessing DOM properties.
      if (target instanceof Node && target !== document.body &&
        target !== document.documentElement &&
        !appMain?.contains(target) && !appHeader?.contains(target)) {return}
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey
      const controlSearch = event.key.toLowerCase() === 'k' && (event.ctrlKey !== event.metaKey)
      // oxlint-disable-next-line @nkzw/no-instanceof -- Same-document event target must be a DOM element.
      const editable = target instanceof HTMLElement &&
        (target.matches('input, textarea, select') || target.isContentEditable)
      if (event.defaultPrevented || event.repeat || event.isComposing || (!slash && !controlSearch) || event.altKey || (slash && editable)) {return}
      event.preventDefault()
      focusTaskSearch()
    }
    document.addEventListener('keydown', handleTaskSearchShortcut)
    return () => document.removeEventListener('keydown', handleTaskSearchShortcut)
  }, [focusTaskSearch])
  const [showProjects, setShowProjects] = useState(true)
  const [filterSetName, setFilterSetName] = useState('')
  const [savedViewName, setSavedViewName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const customFields = state.customFields ?? []
  const view = useTaskViewPreferences(initialViewPreferences, customFields, onViewPreferencesChange, setError)
  const { preferences: viewPreferences, update: updatePreferences, updateFilters: updateFilterSortPreferences,
    switchView: changeTaskViewMode, group: taskGroup, mode: taskViewMode, savedFilterSets, savedViews } = view
  const { projectView, query: searchQuery, status: statusFilter, priority: priorityFilter, dueDate: dueDateFilter, sort: taskSort } = viewPreferences
  const { fields: filterableCustomFields, effectiveFilter: effectiveCustomFieldFilter, controlField: customFieldFilterControlField,
    controlValue: customFieldFilterControlValue, sortField: activeCustomFieldSortField, effectiveSort: effectiveCustomFieldSort } = view.custom
  const textEditing = useTaskTextEditing({ rename: onRenameTask, describe: onChangeTaskDescription }, setError)
  const taskTimeEditing = useTaskTimeEditing({ onChangeTaskTimeEstimate, onAddTaskTrackedMinutes, onStartTaskTimer, onStopTaskTimer, onDeleteTaskTimeEntry }, setError)
  const customFieldEditing = useTaskCustomFieldEditing({ onChangeTaskCustomFieldValue })
  const taskChecklistEditing = useTaskChecklistEditing({ onAddChecklistItem, onRenameChecklistItem, onChangeChecklistItemCompleted, onDeleteChecklistItem, onMoveChecklistItem }, setError)
  const [taskReorderResult, setTaskReorderResult] = useState('')

  const hierarchy = useWorkspaceHierarchyEditing({
    onCreateProject, onRenameProject, onChangeProjectDescription,
    onCreateTaskList, onRenameTaskList, onCreateTask, onCreateSubtask,
  }, setError)

  const relationships = state.relationships ?? []
  const people = state.people ?? []
  const tags = state.tags ?? []
  const areas = state.areas ?? []
  const lists = state.lists ?? []
  const index = deriveWorkspaceTaskIndex(state)
  const { activeProjects, archivedProjects, activeTasks, archivedTaskRoots } = index
  const relationshipEditing = useTaskRelationshipEditing(state.tasks, activeTasks, relationships, { onCreateTaskRelationship, onDeleteTaskRelationship }, setError)
  const board = useBoardStatusInteraction(activeTasks, onChangeTaskStatus)
  const archivedTaskRootIds = archivedTaskRoots.map((task) => task.id)
  const workspaceSummary = summarizeTasks(activeTasks)
  const projectLabel = activeProjects.length === 1 ? 'project' : 'projects'
  const taskLabel = workspaceSummary.total === 1 ? 'task' : 'tasks'

  const effectiveProjectView =
    projectView === 'all' ||
    index.activeProjectIds.has(projectView)
      ? projectView
      : 'all'
  const visibleProjects = activeProjects.filter(
    (project) =>
      effectiveProjectView === 'all' || project.id === effectiveProjectView,
  )
  const visibleProjectIds = new Set(visibleProjects.map((project) => project.id))
  const visibleTasks = selectVisibleTasks(
    activeTasks.filter(task => visibleProjectIds.has(task.projectId)),
    {
      query: searchQuery,
      status: statusFilter,
      priority: priorityFilter,
      dueDate: dueDateFilter,
      customField: effectiveCustomFieldFilter,
    },
    taskSort,
    customFields,
    effectiveCustomFieldSort,
  )
  const visibleTasksByProject = groupByProject(visibleTasks)
  const detailTask = detailTaskId === null ? undefined : index.activeTasksById.get(detailTaskId)
  const selectedTask = detailTask && visibleProjectIds.has(detailTask.projectId) ? detailTask : undefined
  const selectedTaskId = selectedTask?.id
  function closeTaskDetails() {
    const trigger = selectedTaskId ? document.getElementById(`task-open-${selectedTaskId}`) : null
    const focusTarget = trigger ?? taskSearchRef.current ?? document.getElementById('workspace-content')
    focusTarget?.focus()
    setDetailTaskId(null)
  }
  function handleTaskRemoved(taskId: string) {
    const removedIds = collectTaskSubtreeIds(state.tasks, [taskId])
    if (detailTaskId && removedIds.has(detailTaskId)) {setDetailTaskId(null)}
    const currentIndex = visibleTasks.findIndex(task => task.id === taskId)
    const adjacentTask = visibleTasks.slice(currentIndex + 1).find(task => !removedIds.has(task.id))
      ?? visibleTasks.slice(0, currentIndex).reverse().find(task => !removedIds.has(task.id))
    const focusTarget = adjacentTask ? document.getElementById(`task-open-${adjacentTask.id}`) : null
    const target = focusTarget ?? taskSearchRef.current ?? document.getElementById('workspace-content')
    target?.focus()
  }
  const visibleTaskIds = visibleTasks.map(task => task.id)
  const bulk = useTaskBulkSelection(visibleTaskIds, archivedTaskRootIds, setError)
  const {
    selected: selectedVisibleTaskIds,
    selectedSet: selectedVisibleTaskIdSet,
    visibleSet: visibleTaskIdSet,
    allSelected: allVisibleTasksSelected,
    change: changeVisibleTaskSelection,
    changeAll: changeAllVisibleTaskSelection,
  } = bulk.active
  const {
    selected: selectedVisibleArchivedTaskIds,
    selectedSet: selectedVisibleArchivedTaskIdSet,
    allSelected: allArchivedTaskRootsSelected,
    change: changeArchivedTaskSelection,
    changeAll: changeAllArchivedTaskSelection,
    run: runArchivedBulkAction,
  } = bulk.archived
  const bulkSelectionMode = bulk.enabled
  const gantt = useGanttInteraction({
    preferences: viewPreferences,
    updatePreferences,
    onError: setError,
    onChangeSchedule: onChangeTaskGanttSchedule,
    visibleProjects,
    visibleTasks: activeTasks.filter(task => visibleTaskIdSet.has(task.id)),
    relationships,
    onSelect: bulk.select,
  })

  return (
    <>
      <a className="skip-link" href="#workspace-content">Skip to workspace content</a>
      <header className="workspace-app-header">
        <h1>uduzgak</h1>
      </header>
      <main id="workspace-content" tabIndex={-1} className={`workspace-shell${selectedTask ? ' workspace-shell-with-detail' : ''}`}>
      <WorkspaceProjectNavigation areas={areas} projects={activeProjects} selected={effectiveProjectView}
        countTasks={projectId => index.tasksByProject.get(projectId)?.length ?? 0}
        onSelect={projectId => {setDetailTaskId(null); updatePreferences({ projectView: projectId })}} />
      <div className="workspace-main-content">
      <nav aria-label="Workspace navigation" className="workspace-navigation">
        <a href="#workspace-filters" onClick={() => setShowTaskFilters(true)}>Task filters</a>
        <a href="#workspace-projects" onClick={() => setShowProjects(true)}>Projects</a>
      </nav>
      <p className="workspace-summary">
        {activeProjects.length} {projectLabel} · {workspaceSummary.total}{' '}
        {taskLabel} · {workspaceSummary.done} done
      </p>

      <button
        type="button"
        onClick={() => setActivityHistoryOpen((current) => !current)}
      >
        {activityHistoryOpen
          ? 'Hide activity history'
          : `Show activity history (${state.activity?.length ?? 0})`}
      </button>

      {activityHistoryOpen ? (
        <section>
          <h2>Activity history</h2>
          {(state.activity?.length ?? 0) === 0 ? (
            <p>No activity yet.</p>
          ) : (
            <ol aria-label="Activity history entries">
              {[...(state.activity ?? [])].reverse().map((entry) => (
                <li key={entry.sequence}>
                  <time dateTime={entry.occurredAt}>{entry.occurredAt}</time>{' '}
                  {describeTaskActivityEntry(entry)}
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}

      {onAddTaskAttachment && onDeleteTaskAttachment ? (
        <p>Attachment metadata only. File content is not stored.</p>
      ) : null}

      <button type="button" className="workspace-disclosure-button" aria-controls="workspace-filters"
        aria-expanded={showTaskFilters} onClick={() => setShowTaskFilters(value => !value)}>
        {showTaskFilters ? "Hide task filters" : "Show task filters"}
      </button>
      <div id="workspace-filters" role="region" aria-label="Task filters and sorting" className="workspace-filters" hidden={!showTaskFilters}>
      {error ? <p role="alert">{error}</p> : null}
      <p role="status" aria-label="Task reorder result" aria-live="polite">{taskReorderResult}</p>
      <BoardStatusFeedback interaction={board} showUndo={taskViewMode === 'board'} />

      <label htmlFor="task-search">Search tasks</label>
      <small className="task-search-shortcut-hint">Press / to search tasks</small>
      <small className="task-search-shortcut-hint">Or use Ctrl+K / Cmd+K</small>
      <input
        aria-keyshortcuts="/ Control+K Meta+K"
        id="task-search"
        type="search"
        enterKeyHint="search"
        ref={taskSearchRef}
        value={searchQuery}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            if (searchQuery !== '') {
              updateFilterSortPreferences({ query: '' })
            } else {
              event.currentTarget.blur()
            }
          }
        }}
        onChange={(event) =>
          updateFilterSortPreferences({ query: event.target.value })
        }
      />

      <button type="button" disabled={searchQuery === ''} onClick={() => {
        updateFilterSortPreferences({ query: '' })
        taskSearchRef.current?.focus()
      }}>
        Clear task search
      </button>

      <label htmlFor="task-status-filter">Filter by status</label>
      <select
        id="task-status-filter"
        value={statusFilter}
        onChange={(event) =>
          selectValue(event.target.value, ['all', ...taskStatuses] as const, status => updateFilterSortPreferences({ status }))
        }
      >
        <option value="all">All statuses</option>
        <option value="todo">To do</option>
        <option value="doing">Doing</option>
        <option value="done">Done</option>
      </select>

      <label htmlFor="task-priority-filter">Filter by priority</label>
      <select
        id="task-priority-filter"
        value={priorityFilter}
        onChange={(event) =>
          selectValue(event.target.value, ['all', ...taskPriorities] as const, priority => updateFilterSortPreferences({ priority }))
        }
      >
        <option value="all">All priorities</option>
        <option value="low">Low</option>
        <option value="normal">Normal</option>
        <option value="high">High</option>
      </select>



      <label htmlFor="custom-field-filter">Custom field filter</label>
      <select
        id="custom-field-filter"
        value={customFieldFilterControlField?.id ?? ''}
        onChange={event => view.custom.selectField(event.target.value)}
      >
        <option value="">No custom field filter</option>
        {filterableCustomFields.map((field) => (
          <option key={field.id} value={field.id}>
            {field.name}
          </option>
        ))}
      </select>

      {customFieldFilterControlField?.type === 'select' ? (
        <label>
          Filter custom field {customFieldFilterControlField.name}
          <select
            aria-label={`Filter custom field ${customFieldFilterControlField.name}`}
            value={customFieldFilterControlValue}
            onChange={event => view.custom.changeFilterValue(customFieldFilterControlField, event.target.value)}
          >
            <option value="">Choose option</option>
            {(customFieldFilterControlField.options ?? []).map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
      ) : customFieldFilterControlField?.type === 'checkbox' ? (
        <label>
          <input
            type="checkbox"
            aria-label={`Filter custom field ${customFieldFilterControlField.name}`}
            checked={
              effectiveCustomFieldFilter?.fieldId ===
                customFieldFilterControlField.id &&
              effectiveCustomFieldFilter.value === true
            }
            onChange={event => view.custom.changeFilterValue(customFieldFilterControlField, event.target.checked)}
          />
          Filter custom field {customFieldFilterControlField.name}
        </label>
      ) : customFieldFilterControlField ? (
        <label>
          Filter custom field {customFieldFilterControlField.name}
          <input
            aria-label={`Filter custom field ${customFieldFilterControlField.name}`}
            type={
              customFieldFilterControlField.type === 'number'
                ? 'number'
                : customFieldFilterControlField.type === 'date'
                  ? 'date'
                  : 'text'
            }
            value={customFieldFilterControlValue}
            onChange={event => view.custom.changeFilterValue(customFieldFilterControlField, event.target.value)}
          />
        </label>
      ) : null}

      <label htmlFor="task-due-date-filter">Filter by due date</label>
      <select
        id="task-due-date-filter"
        value={dueDateFilter}
        onChange={(event) =>
          selectValue(event.target.value, ['all', 'withDueDate', 'withoutDueDate'] as const, dueDate => updateFilterSortPreferences({ dueDate }))
        }
      >
        <option value="all">All due dates</option>
        <option value="withDueDate">With due date</option>
        <option value="withoutDueDate">Without due date</option>
      </select>



      <label htmlFor="task-sort">Sort tasks</label>
      <select
        id="task-sort"
        value={
          activeCustomFieldSortField
            ? `custom:${activeCustomFieldSortField.id}`
            : taskSort
        }
        onChange={(event) => {
          const value = event.target.value

          if (value.startsWith('custom:')) {
            updateFilterSortPreferences({
              customFieldSortFieldId: value.slice('custom:'.length),
            })
            return
          }

          selectValue(value, ['created', 'title', 'dueDate', 'priority', 'manual'] as const,
            sort => updateFilterSortPreferences({ sort, customFieldSortFieldId: undefined }))
        }}
      >
        <option value="created">Created</option>
        <option value="title">Title</option>
        <option value="dueDate">Due date</option>
        <option value="priority">Priority</option>
        <option value="manual">Manual</option>
        {filterableCustomFields.map((field) => (
          <option key={field.id} value={`custom:${field.id}`}>
            Custom field: {field.name}
          </option>
        ))}
      </select>

      <label htmlFor="task-view">Task view</label>
      <select
        id="task-view"
        value={taskViewMode}
        onChange={event => {
          if (isTaskViewMode(event.target.value)) {changeTaskViewMode(event.target.value)}
        }}
      >
        <option value="list">List</option>
        <option value="board">Board</option>
        <option value="calendar">Calendar</option>
        <option value="table">Table</option>
        <option value="timeline">Timeline</option>
        <option value="gantt">Gantt</option>
      </select>

      <label htmlFor="task-group">Group tasks</label>
      <select
        id="task-group"
        value={taskGroup}
        onChange={(event) =>
          selectValue(event.target.value, ['none', 'status', 'priority', 'list'] as const, group => updatePreferences({ group }))
        }
      >
        <option value="none">None</option>
        <option value="status">Status</option>
        <option value="priority">Priority</option>
        <option value="list">List</option>
      </select>

      <label>
        <input
          type="checkbox"
          aria-label="Select all visible tasks"
          checked={allVisibleTasksSelected}
          onChange={(event) =>
            changeAllVisibleTaskSelection(event.target.checked)
          }
        />
        Select all visible tasks
      </label>
      {activeProjects.length > 0 && activeTasks.length === 0 ? (
        <p role="status" aria-label="No tasks in workspace">No tasks yet. Add a task to a project below.</p>
      ) : null}
      {visibleTaskIds.length === 0 && activeTasks.length > 0 ? (
        <div role="status" aria-label="No matching tasks">
          <p>No tasks match the current filters.</p>
          <button type="button" onClick={() => {
            view.clearFilters()
          }}>Clear filters and show tasks</button>
        </div>
      ) : null}
      <span role="status" aria-label="Visible task count">
        {visibleTaskIds.length} visible {visibleTaskIds.length === 1 ? 'task' : 'tasks'}
      </span>
      <span>
        {selectedVisibleTaskIds.length}{' '}
        {selectedVisibleTaskIds.length === 1 ? 'task' : 'tasks'} selected
      </span>
      {onRestoreTasks ? (
        <span>
          {selectedVisibleArchivedTaskIds.length}{' '}
          {selectedVisibleArchivedTaskIds.length === 1
            ? 'archived task'
            : 'archived tasks'}{' '}
          selected
        </span>
      ) : null}

      <BulkTaskActions
        bulk={bulk}
        commands={{ onChangeTasksStatus, onChangeTasksPriority, onChangeTasksTag, onChangeTasksAssignee, onChangeTasksStartDate, onChangeTasksDueDate, onChangeTasksCustomFieldValue, onChangeTasksProject, onChangeTasksList, onArchiveTasks, onDeleteTasks }}
        visibleTasks={visibleTasks}
        projects={activeProjects}
        lists={lists}
        customFields={customFields}
        tags={tags}
        people={people}
      />

      <label htmlFor="filter-set-name">Filter set name</label>
      <input
        id="filter-set-name"
        value={filterSetName}
        onChange={(event) => setFilterSetName(event.target.value)}
      />
      <button
        type="button"
        onClick={() => {
          if (view.saveFilterSet(filterSetName)) {setFilterSetName('')}
        }}
      >
        Save current filters
      </button>

      {savedFilterSets.length > 0 ? (
        <section>
          <h2>Saved filter sets</h2>
          <ul>
            {savedFilterSets.map((filterSet) => (
              <li key={filterSet.name}>
                <span>{filterSet.name}</span>
                <button
                  type="button"
                  aria-label={`Apply saved filter set ${filterSet.name}`}
                  onClick={() => view.applyFilterSet(filterSet.name)}
                >
                  Apply
                </button>
                <button
                  type="button"
                  aria-label={`Delete saved filter set ${filterSet.name}`}
                  onClick={() => view.deleteFilterSet(filterSet.name)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <label htmlFor="saved-view-name">Saved view name</label>
      <input
        id="saved-view-name"
        value={savedViewName}
        onChange={(event) => setSavedViewName(event.target.value)}
      />
      <button
        type="button"
        onClick={() => {
          if (view.saveView(savedViewName)) {setSavedViewName('')}
        }}
      >
        Save current view
      </button>

      {savedViews.length > 0 ? (
        <section>
          <h2>Saved views</h2>
          <ul>
            {savedViews.map((savedView) => (
              <li key={savedView.name}>
                <span>{savedView.name}</span>
                <button
                  type="button"
                  aria-label={`Apply saved view ${savedView.name}`}
                  onClick={() => view.applyView(savedView.name)}
                >
                  Apply
                </button>
                <button
                  type="button"
                  aria-label={`Delete saved view ${savedView.name}`}
                  onClick={() => view.deleteView(savedView.name)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => {
          view.clearFilters()
        }}
      >
        Clear task filters
      </button>

      </div>
      <button type="button" className="workspace-disclosure-button" aria-controls="workspace-projects"
        aria-expanded={showProjects} onClick={() => setShowProjects(value => !value)}>
        {showProjects ? "Hide projects and tasks" : "Show projects and tasks"}
      </button>
      <div id="workspace-projects" role="region" aria-label="Projects and tasks" className="workspace-projects" hidden={!showProjects}>


      {activeProjects.length === 0 ? (
        <div role="status" aria-label="Empty workspace guidance" className="workspace-empty-guidance">
          <p>Create your first project to organize tasks and lists.</p>
          <a href="#project-create">Go to project creation</a>
        </div>
      ) : null}
      <span id="project-create" />
      <ProjectCreator editing={hierarchy.project} />

      {taskViewMode === 'gantt' && activeProjects.length > 0 ? (
        <GanttViewControls {...gantt.controls} />
      ) : null}

      {activeProjects.length === 0 ? (
        <p>No projects yet.</p>
      ) : (
        visibleProjects.map((project) => {
          const projectLists = index.listsByProject.get(project.id) ?? []
          const projectTasks = index.tasksByProject.get(project.id) ?? []
          const tasks = visibleTasksByProject.get(project.id) ?? []
          const projection = createTaskViewProjection(taskViewMode, tasks, projectLists, taskGroup)
          const projectSummary = summarizeTasks(projectTasks)
          const renderTask = (task: Task) => {
            if (bulkSelectionMode && taskViewMode === 'list') {
              return (
                <li key={task.id}>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`Select task ${task.title}`}
                      checked={selectedVisibleTaskIdSet.has(task.id)}
                      onChange={(event) =>
                        changeVisibleTaskSelection(
                          task.id,
                          event.target.checked,
                        )
                      }
                    />
                    Select task {task.title}
                  </label>
                  <span>{task.title}</span>
                </li>
              )
            }

            const parentTask =
              task.parentTaskId === undefined
                ? undefined
                : index.tasksById.get(task.parentTaskId)
            const immediateSubtaskCount = index.subtaskCounts.get(task.id) ?? 0
            return (
              <TaskWorkItem key={task.id} task={task} parentTask={parentTask}
                immediateSubtaskCount={immediateSubtaskCount} viewMode={taskViewMode}
                manualSort={taskSort === 'manual'} detailsOpen={selectedTaskId === task.id}
                selected={selectedVisibleTaskIdSet.has(task.id)} canChangeStatus={!!onChangeTaskStatus}
                projectTasks={projectTasks} activeTasksById={index.activeTasksById} board={board}
                onOpenDetails={() => setDetailTaskId(task.id)}
                onSelect={selected => changeVisibleTaskSelection(task.id, selected)}
                onReordered={setTaskReorderResult} onTaskRemoved={handleTaskRemoved}
                reportError={setError}
                onMoveTask={onMoveTask} onMoveTaskBefore={onMoveTaskBefore} onMoveTaskAfter={onMoveTaskAfter}
                onChangeTaskPriority={onChangeTaskPriority} onChangeTaskStartDate={onChangeTaskStartDate}
                onChangeTaskDueDate={onChangeTaskDueDate} onDuplicateTask={onDuplicateTask}
                onSaveTaskTemplate={onSaveTaskTemplate} onArchiveTask={onArchiveTask} onDeleteTask={onDeleteTask} />
            )
          }

          return (
            <section key={project.id} className="workspace-project">
              <h2>{project.name}</h2>
              <p className="project-summary">
                {projectSummary.done} of {projectSummary.total} tasks done
              </p>

              <p className="project-visible-count">
                Showing {tasks.length} of {projectTasks.length} tasks
              </p>
              <a className="project-management-link" href={`#project-management-${encodeURIComponent(project.id)}`}>
                Manage project
              </a>

              <TaskCreator project={project} lists={projectLists} editing={hierarchy.task} />

              {tasks.length === 0 && taskViewMode !== 'board' ? (
                <p>{projectTasks.length === 0 ? 'No tasks yet.' : 'No matching tasks.'}</p>
              ) : (
                <>
                  {taskViewMode === 'gantt' ? (
                    <GanttProjectOverview projectName={project.name} tasks={tasks} relationships={relationships} gantt={gantt}
                      onChangeTaskMilestone={onChangeTaskMilestone}
                      onCaptureTaskGanttBaseline={onCaptureTaskGanttBaseline}
                    />
                  ) : null}
                  {projection.mode === 'timeline' ? (
                    <ol
                      className="task-timeline-summary"
                      aria-label={`Task timeline for ${project.name}`}
                    >
                      {projection.items.map((item) => (
                        <li
                          key={item.task.id}
                          aria-label={`${item.dueDateLabel} timeline item ${item.task.title}`}
                        >
                          <span>{item.dueDateLabel}</span>
                          <span>{item.task.title}</span>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {projection.mode === 'table' ? (
                    <table
                      className="task-table-summary"
                      aria-label={`Task table for ${project.name}`}
                    >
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
                        {projection.rows.map((row) => (
                          <tr key={row.taskId}>
                            <td>{row.title}</td>
                            <td>{row.status}</td>
                            <td>{row.priority}</td>
                            <td>{row.dueDate}</td>
                            <td>{row.list}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}
                  {taskViewMode === 'board' ? (
                    <>
                      {searchQuery !== '' || statusFilter !== 'all' || priorityFilter !== 'all' || dueDateFilter !== 'all' || effectiveCustomFieldFilter !== undefined ? (
                        <button type="button" data-testid="board-reset-filters" title="Clear active Board task filters" aria-description="Clear filters while keeping the current view" onClick={() => {
                          view.clearFilters()
                          board.setMessage('Board filters cleared')
                          taskSearchRef.current?.focus()
                        }}>Show all Board tasks</button>
                      ) : null}
                      <p role="status" aria-label="Board visible summary">
                        {tasks.length} of {projectTasks.length} tasks visible
                      </p>
                      <p id={`board-keyboard-help-${project.id}`}>Use status buttons or the status selector to move tasks without dragging.</p>
                    </>
                  ) : null}
                  {projection.mode === 'board' ? (
                    <ul className="task-board" aria-label={`Board for ${project.name}`}>
                      {projection.columns.map(column => (
                        <BoardColumn key={column.key} projectId={project.id} status={column.key}
                          count={column.tasks.length} interaction={board}>
                          {column.tasks.map(renderTask)}
                        </BoardColumn>
                      ))}
                    </ul>
                  ) : (
                    <ul
                      className={
                        taskViewMode === 'calendar'
                            ? 'task-calendar'
                            : taskViewMode === 'timeline'
                              ? 'task-timeline-details'
                              : taskViewMode === 'gantt'
                                ? 'task-gantt-details'
                              : taskViewMode === 'table'
                                ? 'task-table-details'
                                : undefined
                      }
                    >
                      {projection.entries.map((entry) => {
                        if (entry.type === 'group') {
                          return (
                            <li key={`task-group-${entry.key}`}>
                              <h3>{entry.label}</h3>
                            </li>
                          )
                        }

                        if (entry.type === 'calendar-section') {
                          return (
                            <li
                              key={`calendar-section-${entry.key}`}
                              className="task-calendar-heading"
                            >
                              <h3>{entry.label}</h3>
                            </li>
                          )
                        }

                        return renderTask(entry.task)
                      })}
                    </ul>
                  )}
                </>
              )}
              <WorkspaceProjectManagement project={project} activeProjects={activeProjects}
                areas={areas} projectLists={projectLists} listCounts={index.listCounts}
                projectEditing={hierarchy.project} listEditing={hierarchy.list}
                onChangeProjectArea={onChangeProjectArea} onDeleteTaskList={onDeleteTaskList}
                onMoveTaskList={onMoveTaskList} onMoveTaskListBefore={onMoveTaskListBefore}
                onMoveTaskListAfter={onMoveTaskListAfter} onMoveProject={onMoveProject}
                onMoveProjectBefore={onMoveProjectBefore} onMoveProjectAfter={onMoveProjectAfter}
                onArchiveProject={onArchiveProject} onDeleteProject={onDeleteProject}
                onSaveProjectTemplate={onSaveProjectTemplate} reportError={setError}
                onProjectRemoved={projectId => {
                  if (effectiveProjectView === projectId) {updatePreferences({ projectView: 'all' })}
                }} />
            </section>
          )
        })
      )}


      <WorkspaceMetadataPanels
        areas={areas}
        activeProjects={activeProjects}
        customFields={customFields}
        people={people}
        tags={tags}
        setError={setError}
        clearTaskFieldDrafts={customFieldEditing.clearField}
        onAddCustomFieldOption={onAddCustomFieldOption}
        onChangeCustomFieldType={onChangeCustomFieldType}
        onConfigureCustomFieldFormula={onConfigureCustomFieldFormula}
        onCreateArea={onCreateArea}
        onCreateCustomField={onCreateCustomField}
        onCreatePerson={onCreatePerson}
        onCreateTag={onCreateTag}
        onDeleteArea={onDeleteArea}
        onDeleteCustomField={onDeleteCustomField}
        onDeleteCustomFieldOption={onDeleteCustomFieldOption}
        onDeletePerson={onDeletePerson}
        onDeleteTag={onDeleteTag}
        onMoveArea={onMoveArea}
        onRenameArea={onRenameArea}
        onRenameCustomField={onRenameCustomField}
        onRenameCustomFieldOption={onRenameCustomFieldOption}
        onRenamePerson={onRenamePerson}
        onRenameTag={onRenameTag}
      />

      <WorkspaceTemplates
        taskTemplates={state.taskTemplates ?? []}
        projectTemplates={state.projectTemplates ?? []}
        activeProjects={activeProjects}
        lists={lists}
        onCreateTaskFromTemplate={onCreateTaskFromTemplate}
        onCreateProjectFromTemplate={onCreateProjectFromTemplate}
        onDeleteTaskTemplate={onDeleteTaskTemplate}
        onDeleteProjectTemplate={onDeleteProjectTemplate}
        setError={setError}
      />

      {archivedProjects.length > 0 ? (
        <section>
          <h2>Archived projects</h2>
          <ul>
            {archivedProjects.map((project) => (
              <li key={project.id}>
                <span>{project.name}</span>
                {onRestoreProject ? (
                  <button
                    type="button"
                    onClick={() => onRestoreProject(project.id)}
                  >
                    Restore project {project.name}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {archivedTaskRoots.length > 0 ? (
        <section>
          <h2>Archived tasks</h2>
          {onRestoreTasks ? (
            <>
              <label>
                <input
                  type="checkbox"
                  aria-label="Select all archived tasks"
                  checked={allArchivedTaskRootsSelected}
                  onChange={(event) =>
                    changeAllArchivedTaskSelection(event.target.checked)
                  }
                />
                Select all archived tasks
              </label>
              <button
                type="button"
                disabled={selectedVisibleArchivedTaskIds.length === 0}
                onClick={() =>
                  runArchivedBulkAction(() =>
                    onRestoreTasks(selectedVisibleArchivedTaskIds),
                  )
                }
              >
                Restore selected archived tasks
              </button>
            </>
          ) : null}
          <ul>
            {archivedTaskRoots.map((task) => (
              <li key={task.id}>
                {onRestoreTasks ? (
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`Select archived task ${task.title}`}
                      checked={selectedVisibleArchivedTaskIdSet.has(task.id)}
                      onChange={(event) =>
                        changeArchivedTaskSelection(task.id, event.target.checked)
                      }
                    />
                    Select archived task {task.title}
                  </label>
                ) : null}
                <span>{task.title}</span>
                {onRestoreTask ? (
                  <button
                    type="button"
                    onClick={() => onRestoreTask(task.id)}
                  >
                    Restore task {task.title}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      </div>
      </div>
      {selectedTask ? (
        <TaskDetailPanel task={selectedTask} people={people} tags={tags} customFields={customFields}
          lists={index.listsByProject.get(selectedTask.projectId) ?? []} activeProjects={activeProjects}
          relationshipEditing={relationshipEditing} customFieldEditing={customFieldEditing}
          subtaskEditing={hierarchy.task} taskChecklistEditing={taskChecklistEditing}
          textEditing={textEditing} taskTimeEditing={taskTimeEditing}
          onChangeTaskAssignee={onChangeTaskAssignee} onChangeTaskTag={onChangeTaskTag}
          onChangeTaskList={onChangeTaskList} onChangeTaskProject={onChangeTaskProject}
          onAddTaskAttachment={onAddTaskAttachment} onDeleteTaskAttachment={onDeleteTaskAttachment}
          onChangeTaskRecurrence={onChangeTaskRecurrence}
          reportError={setError} onClose={closeTaskDetails} />
      ) : null}
    </main>
    </>
  )
}
