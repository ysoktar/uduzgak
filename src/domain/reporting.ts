import { summarizeGoalProgress } from './goal-progress'

import type { GoalProgressSummary } from './goal-progress'

import type { Task } from './task'
import type { WorkspaceState } from './workspace'

export interface TaskStatusReport {
  todo: number
  doing: number
  done: number
  total: number
  completionPercent: number
}

export interface TaskPriorityReport {
  low: number
  normal: number
  high: number
  total: number
}

export interface OpenTaskDueDateReport {
  overdue: number
  dueToday: number
  upcoming: number
  unscheduled: number
  totalOpen: number
}

export interface ProjectCompletionReportRow {
  projectId: string
  projectName: string
  totalTasks: number
  doneTasks: number
  completionPercent: number
}

export interface GoalProgressReportRow extends GoalProgressSummary {
  goalId: string
  goalName: string
}

export interface WorkspaceReportingSnapshot {
  taskStatus: TaskStatusReport
  taskPriority: TaskPriorityReport
  openTaskDueDates: OpenTaskDueDateReport
  projects: Array<ProjectCompletionReportRow>
  goals: Array<GoalProgressReportRow>
}

function reportableTasks(workspace: WorkspaceState): Array<Task> {
  const archivedProjectIds = new Set(
    workspace.projects
      .filter((project) => project.archivedAt !== undefined)
      .map((project) => project.id),
  )

  return workspace.tasks.filter(
    (task) =>
      task.archivedAt === undefined &&
      !archivedProjectIds.has(task.projectId),
  )
}

export function deriveTaskStatusReport(
  workspace: WorkspaceState,
): TaskStatusReport {
  const report: TaskStatusReport = { todo: 0, doing: 0, done: 0, total: 0, completionPercent: 0 }
  for (const task of reportableTasks(workspace)) {
    report[task.status]++
    report.total++
  }
  report.completionPercent = report.total === 0 ? 0 : (report.done / report.total) * 100
  return report
}

export function deriveTaskPriorityReport(
  workspace: WorkspaceState,
): TaskPriorityReport {
  const report: TaskPriorityReport = { low: 0, normal: 0, high: 0, total: 0 }
  for (const task of reportableTasks(workspace)) {
    report[task.priority]++
    report.total++
  }
  return report
}

export function deriveOpenTaskDueDateReport(
  workspace: WorkspaceState,
  reportDate: string,
): OpenTaskDueDateReport {
  const report: OpenTaskDueDateReport = { overdue: 0, dueToday: 0, upcoming: 0, unscheduled: 0, totalOpen: 0 }
  for (const task of reportableTasks(workspace)) {
    if (task.status === 'done') {continue}
    report.totalOpen++
    if (task.dueDate === undefined) {report.unscheduled++}
    else if (task.dueDate < reportDate) {report.overdue++}
    else if (task.dueDate === reportDate) {report.dueToday++}
    else {report.upcoming++}
  }
  return report
}

export function deriveProjectCompletionReport(
  workspace: WorkspaceState,
): Array<ProjectCompletionReportRow> {
  const tasks = reportableTasks(workspace)

  return workspace.projects
    .filter((project) => project.archivedAt === undefined)
    .map((project) => {
      const projectTasks = tasks.filter((task) => task.projectId === project.id)
      const doneTasks = projectTasks.filter((task) => task.status === 'done').length

      return {
        projectId: project.id,
        projectName: project.name,
        totalTasks: projectTasks.length,
        doneTasks,
        completionPercent:
          projectTasks.length === 0
            ? 0
            : (doneTasks / projectTasks.length) * 100,
      }
    })
}

export function deriveGoalProgressReport(
  workspace: WorkspaceState,
): Array<GoalProgressReportRow> {
  return (workspace.goals ?? []).map((goal) => ({
    goalId: goal.id,
    goalName: goal.name,
    ...summarizeGoalProgress(goal, workspace.tasks),
  }))
}

export function deriveWorkspaceReportingSnapshot(
  workspace: WorkspaceState,
  reportDate: string,
): WorkspaceReportingSnapshot {
  return {
    taskStatus: deriveTaskStatusReport(workspace),
    taskPriority: deriveTaskPriorityReport(workspace),
    openTaskDueDates: deriveOpenTaskDueDateReport(workspace, reportDate),
    projects: deriveProjectCompletionReport(workspace),
    goals: deriveGoalProgressReport(workspace),
  }
}
