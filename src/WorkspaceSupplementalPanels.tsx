import { AutomationPanel } from './AutomationPanel'
import { DashboardPanel } from './DashboardPanel'
import { GoalPanel } from './GoalPanel'
import { KnowledgePanel } from './KnowledgePanel'
import type { WorkspaceCommands } from './application/workspace-commands'
import type { DashboardViewModel } from './domain/dashboard'
import type { WorkspaceState } from './domain/workspace'

export interface WorkspaceSupplementalPanelsProps {
  state: WorkspaceState
  dashboard: DashboardViewModel
  commands: WorkspaceCommands
  runAction: <T>(action: () => T) => boolean
}

/** Supplementary local workspace editors share the guarded command boundary. */
export function WorkspaceSupplementalPanels({
  state, dashboard, commands, runAction,
}: WorkspaceSupplementalPanelsProps) {
  return (
    <>
      <DashboardPanel dashboard={dashboard} />
      <KnowledgePanel
        state={state}
        onAddKnowledgeDocument={(title, input) => runAction(() => commands.addKnowledgeDocument(title, input))}
        onRenameKnowledgeDocument={(documentId, title) => runAction(() => commands.renameKnowledgeDocument(documentId, title))}
        onChangeKnowledgeDocumentContent={(documentId, content) => runAction(() => commands.changeKnowledgeDocumentContent(documentId, content))}
        onChangeKnowledgeDocumentKind={(documentId, kind) => runAction(() => commands.changeKnowledgeDocumentKind(documentId, kind))}
        onChangeKnowledgeDocumentProject={(documentId, projectId) => runAction(() => commands.changeKnowledgeDocumentProject(documentId, projectId))}
        onChangeKnowledgeDocumentSourceOfTruth={(documentId, sourceOfTruth) => runAction(() => commands.changeKnowledgeDocumentSourceOfTruth(documentId, sourceOfTruth))}
        onDeleteKnowledgeDocument={(documentId) => runAction(() => commands.deleteKnowledgeDocument(documentId))}
      />
      <GoalPanel
        state={state}
        onAddGoal={(name, input) => runAction(() => commands.addGoal(name, input))}
        onRenameGoal={(goalId, name) => runAction(() => commands.renameGoal(goalId, name))}
        onChangeGoalDescription={(goalId, description) => runAction(() => commands.changeGoalDescription(goalId, description))}
        onChangeGoalTargetType={(goalId, targetType) => runAction(() => commands.changeGoalTargetType(goalId, targetType))}
        onChangeGoalValues={(goalId, targetValue, currentValue) => runAction(() => commands.changeGoalValues(goalId, targetValue, currentValue))}
        onLinkGoalTask={(goalId, taskId) => runAction(() => commands.linkGoalTask(goalId, taskId))}
        onUnlinkGoalTask={(goalId, taskId) => runAction(() => commands.unlinkGoalTask(goalId, taskId))}
        onDeleteGoal={(goalId) => runAction(() => commands.deleteGoal(goalId))}
      />
      <AutomationPanel
        state={state}
        onAddAutomation={(name, input) => runAction(() => commands.addAutomation(name, input))}
        onRenameAutomation={(automationId, name) => runAction(() => commands.renameAutomation(automationId, name))}
        onSetAutomationEnabled={(automationId, enabled) => runAction(() => commands.setAutomationEnabled(automationId, enabled))}
        onChangeAutomationTrigger={(automationId, trigger) => runAction(() => commands.changeAutomationTrigger(automationId, trigger))}
        onChangeAutomationConditions={(automationId, conditions) => runAction(() => commands.changeAutomationConditions(automationId, conditions))}
        onChangeAutomationActions={(automationId, actions) => runAction(() => commands.changeAutomationActions(automationId, actions))}
        onDeleteAutomation={(automationId) => runAction(() => commands.deleteAutomation(automationId))}
      />
    </>
  )
}
