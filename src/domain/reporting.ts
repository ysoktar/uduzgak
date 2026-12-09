import { summarizeGoalProgress } from './goal-progress'

import type { GoalProgressSummary } from './goal-progress'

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

function completionPercent(done: number, total: number): number {
  return total === 0 ? 0 : (done / total) * 100
}

/** Derive all dashboard counts in a single task pass and preserve project order. */
export function deriveWorkspaceReportingSnapshot(
  workspace: WorkspaceState,
  reportDate: string,
): WorkspaceReportingSnapshot {
  const taskStatus: TaskStatusReport = { todo: 0, doing: 0, done: 0, total: 0, completionPercent: 0 }
  const taskPriority: TaskPriorityReport = { low: 0, normal: 0, high: 0, total: 0 }
  const openTaskDueDates: OpenTaskDueDateReport = { overdue: 0, dueToday: 0, upcoming: 0, unscheduled: 0, totalOpen: 0 }
  const archivedProjectIds = new Set<string>()
  const projects = new Map<string, ProjectCompletionReportRow>()
  for (const project of workspace.projects) {
    if (project.archivedAt !== undefined) {
      archivedProjectIds.add(project.id)
    } else {
      projects.set(project.id, {
        projectId: project.id, projectName: project.name, totalTasks: 0, doneTasks: 0, completionPercent: 0,
      })
    }
  }

  for (const task of workspace.tasks) {
    if (task.archivedAt !== undefined || archivedProjectIds.has(task.projectId)) {continue}
    taskStatus[task.status]++
    taskStatus.total++
    taskPriority[task.priority]++
    taskPriority.total++
    const project = projects.get(task.projectId)
    if (project) {
      project.totalTasks++
      if (task.status === 'done') {project.doneTasks++}
    }

    if (task.status === 'done') {continue}
    openTaskDueDates.totalOpen++
    if (task.dueDate === undefined) {openTaskDueDates.unscheduled++}
    else if (task.dueDate < reportDate) {openTaskDueDates.overdue++}
    else if (task.dueDate === reportDate) {openTaskDueDates.dueToday++}
    else {openTaskDueDates.upcoming++}
  }

  taskStatus.completionPercent = completionPercent(taskStatus.done, taskStatus.total)
  for (const project of projects.values()) {
    project.completionPercent = completionPercent(project.doneTasks, project.totalTasks)
  }

  return {
    taskStatus, taskPriority, openTaskDueDates,
    projects: [...projects.values()],
    goals: (workspace.goals ?? []).map(goal => ({
      goalId: goal.id, goalName: goal.name, ...summarizeGoalProgress(goal, workspace.tasks),
    })),
  }
}
