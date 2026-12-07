import { applyAutomationAction, createAutomationExecutionContext } from '../domain/automation-action'

import type { AutomationExecutionContext } from '../domain/automation-action'

import { matchesTaskConditions } from '../domain/automation-condition'
import { indexAutomationTriggers } from '../domain/automation-trigger'
import { deriveTaskActivityEntries } from '../domain/task-activity'
import { workspaceReducer } from '../domain/workspace'

import type { ActivityTrackableWorkspaceAction, WorkspaceState } from '../domain/workspace'

export interface ExecuteAutomationTransactionInput {
  action: ActivityTrackableWorkspaceAction
  occurredAt: string
  maxActionApplications: number
}

export interface AutomationTransactionResult {
  workspace: WorkspaceState
  context: AutomationExecutionContext
}

function applyTrackedMutation(
  workspace: WorkspaceState,
  action: ActivityTrackableWorkspaceAction,
  occurredAt: string,
) {
  const mutated = workspaceReducer(workspace, action)
  const entries = deriveTaskActivityEntries(
    workspace,
    mutated,
    action,
    occurredAt,
  )

  if (entries.length === 0) {
    return { workspace: mutated, entries }
  }

  return {
    workspace: {
      ...mutated,
      activity: [...(workspace.activity ?? []), ...entries],
    },
    entries,
  }
}

export function executeAutomationTransaction(
  workspace: WorkspaceState,
  input: ExecuteAutomationTransactionInput,
): AutomationTransactionResult {
  let context = createAutomationExecutionContext({
    occurredAt: input.occurredAt,
    maxActionApplications: input.maxActionApplications,
  })
  const initiating = applyTrackedMutation(
    workspace,
    input.action,
    input.occurredAt,
  )
  let nextWorkspace = initiating.workspace
  const pendingEntries = [...initiating.entries]

  if (pendingEntries.length === 0) {return { workspace: nextWorkspace, context }}
  const matching = indexAutomationTriggers(nextWorkspace.automations ?? [])
  for (let entryIndex = 0; entryIndex < pendingEntries.length; entryIndex += 1) {
    const entry = pendingEntries[entryIndex]
    const task = nextWorkspace.tasks.find(candidate => candidate.id === entry.taskId)
    if (!task) {continue}

    // All eligibility for this event is evaluated before its first action mutates the snapshot.
    const eligible = matching(entry).filter(automation => matchesTaskConditions(automation.conditions, task))
    for (const automation of eligible) {
      for (const action of automation.actions) {
        const beforeAction = nextWorkspace
        const applied = applyAutomationAction(
          action,
          beforeAction,
          entry.taskId,
          context,
        )
        context = applied.context

        const generatedEntries = deriveTaskActivityEntries(
          beforeAction,
          applied.workspace,
          applied.workspaceAction,
          context.occurredAt,
        )

        nextWorkspace =
          generatedEntries.length === 0
            ? applied.workspace
            : {
                ...applied.workspace,
                activity: [
                  ...(beforeAction.activity ?? []),
                  ...generatedEntries,
                ],
              }
        for (const generated of generatedEntries) {pendingEntries.push(generated)}
      }
    }
  }

  return { workspace: nextWorkspace, context }
}
