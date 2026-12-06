import type { ActivityTrackableWorkspaceAction } from '../domain/workspace'
import { executeAutomationTransaction } from './automation-execution'
import type { WorkspaceRuntime } from './workspace-command-contract'
import type { WorkspaceStore } from './workspace-store'

export function createTrackedWorkspaceEdit(store: WorkspaceStore, runtime: WorkspaceRuntime) {
  function prepare(action: ActivityTrackableWorkspaceAction, occurredAt: string) {
    const before = store.getState()
    const budget = runtime.maxAutomationActionApplications ?? 100
    const result = executeAutomationTransaction(before, {
      action,
      occurredAt,
      maxActionApplications: budget,
    })

    return {
      workspace: result.workspace,
      ranAutomation: result.context.remainingActionApplications !== budget,
      commit() {
        if (store.getState() !== before) {
          throw new Error('Workspace changed before the edit could be committed')
        }
        store.dispatch({
          type: 'workspace/automationTransactionCommitted',
          workspace: result.workspace,
        })
      },
    }
  }

  function dispatch(action: ActivityTrackableWorkspaceAction, occurredAt: string) {
    prepare(action, occurredAt).commit()
  }

  return { prepare, dispatch }
}

export type TrackedWorkspaceEdit = ReturnType<typeof createTrackedWorkspaceEdit>
