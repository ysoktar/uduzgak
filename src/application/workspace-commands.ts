import type { ActivityTrackableWorkspaceAction } from '../domain/workspace'
import { executeAutomationTransaction } from './automation-execution'
import type { WorkspaceStore } from './workspace-store'
import type { WorkspaceRuntime, WorkspaceCommands } from './workspace-command-contract'
import { createKnowledgeAndRulesCommands } from './workspace-knowledge-and-rules-commands'
import { createMetadataCommands } from './workspace-metadata-commands'
import { createProjectsAndTemplatesCommands } from './workspace-projects-and-templates-commands'
import { createTasksCommands } from './workspace-tasks-commands'

export type { WorkspaceRuntime, WorkspaceCommands } from './workspace-command-contract'

export function createWorkspaceCommands(
  store: WorkspaceStore,
  runtime: WorkspaceRuntime,
): WorkspaceCommands {
  function dispatchTracked(
    action: ActivityTrackableWorkspaceAction,
    occurredAt: string,
  ) {
    const result = executeAutomationTransaction(store.getState(), {
      action,
      occurredAt,
      maxActionApplications: runtime.maxAutomationActionApplications ?? 100,
    })

    store.dispatch({
      type: 'workspace/automationTransactionCommitted',
      workspace: result.workspace,
    })
  }

  return {
    ...createKnowledgeAndRulesCommands(store, runtime),
    ...createMetadataCommands(store, runtime, dispatchTracked),
    ...createProjectsAndTemplatesCommands(store, runtime, dispatchTracked),
    ...createTasksCommands(store, runtime, dispatchTracked),
  }
}
