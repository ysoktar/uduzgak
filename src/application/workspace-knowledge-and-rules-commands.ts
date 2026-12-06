import { createAutomation } from '../domain/automation'
import { createGoal } from '../domain/goal'
import { createKnowledgeDocument } from '../domain/knowledge-document'
import type { WorkspaceCommands, WorkspaceRuntime } from './workspace-command-contract'
import type { WorkspaceStore } from './workspace-store'

type Commands = Pick<WorkspaceCommands,
  | 'addKnowledgeDocument'
  | 'renameKnowledgeDocument'
  | 'changeKnowledgeDocumentContent'
  | 'changeKnowledgeDocumentKind'
  | 'changeKnowledgeDocumentSourceOfTruth'
  | 'changeKnowledgeDocumentProject'
  | 'deleteKnowledgeDocument'
  | 'addGoal'
  | 'renameGoal'
  | 'changeGoalDescription'
  | 'changeGoalTargetType'
  | 'changeGoalValues'
  | 'linkGoalTask'
  | 'unlinkGoalTask'
  | 'deleteGoal'
  | 'addAutomation'
  | 'renameAutomation'
  | 'setAutomationEnabled'
  | 'changeAutomationTrigger'
  | 'changeAutomationConditions'
  | 'changeAutomationActions'
  | 'deleteAutomation'
>

export function createKnowledgeAndRulesCommands(
  store: WorkspaceStore,
  runtime: WorkspaceRuntime,
): Commands {
  return {
    addKnowledgeDocument(title, input) {
      const document = createKnowledgeDocument({
        id: runtime.nextId(),
        title,
        kind: input.kind,
        content: input.content,
        projectId: input.projectId,
        sourceOfTruth: input.sourceOfTruth,
      })

      store.dispatch({ type: 'knowledgeDocument/added', document })
      return document
    },

    renameKnowledgeDocument(documentId, title) {
      store.dispatch({
        type: 'knowledgeDocument/titleChanged',
        documentId,
        title,
      })
    },

    changeKnowledgeDocumentContent(documentId, content) {
      store.dispatch({
        type: 'knowledgeDocument/contentChanged',
        documentId,
        content,
      })
    },

    changeKnowledgeDocumentKind(documentId, kind) {
      store.dispatch({
        type: 'knowledgeDocument/kindChanged',
        documentId,
        kind,
      })
    },

    changeKnowledgeDocumentSourceOfTruth(documentId, sourceOfTruth) {
      store.dispatch({
        type: 'knowledgeDocument/sourceOfTruthChanged',
        documentId,
        sourceOfTruth,
      })
    },

    changeKnowledgeDocumentProject(documentId, projectId) {
      store.dispatch({
        type: 'knowledgeDocument/projectChanged',
        documentId,
        projectId,
      })
    },

    deleteKnowledgeDocument(documentId) {
      store.dispatch({ type: 'knowledgeDocument/deleted', documentId })
    },

    addGoal(name, input) {
      const goal = createGoal({
        id: runtime.nextId(),
        name,
        description: input.description,
        targetType: input.targetType,
        targetValue: input.targetValue,
        currentValue: input.currentValue,
      })

      store.dispatch({ type: 'goal/added', goal })
      return goal
    },

    renameGoal(goalId, name) {
      store.dispatch({ type: 'goal/nameChanged', goalId, name })
    },

    changeGoalDescription(goalId, description) {
      store.dispatch({ type: 'goal/descriptionChanged', goalId, description })
    },

    changeGoalTargetType(goalId, targetType) {
      store.dispatch({ type: 'goal/targetTypeChanged', goalId, targetType })
    },

    changeGoalValues(goalId, targetValue, currentValue) {
      store.dispatch({
        type: 'goal/valuesChanged',
        goalId,
        targetValue,
        currentValue,
      })
    },

    linkGoalTask(goalId, taskId) {
      store.dispatch({ type: 'goal/taskLinked', goalId, taskId })
    },

    unlinkGoalTask(goalId, taskId) {
      store.dispatch({ type: 'goal/taskUnlinked', goalId, taskId })
    },

    deleteGoal(goalId) {
      store.dispatch({ type: 'goal/deleted', goalId })
    },

    addAutomation(name, input) {
      const automation = createAutomation({
        id: runtime.nextId(),
        name,
        enabled: input.enabled,
        trigger: input.trigger,
        conditions: input.conditions,
        actions: input.actions,
      })

      store.dispatch({
        type: 'automation/added',
        automation,
      })

      return automation
    },

    renameAutomation(automationId, name) {
      store.dispatch({
        type: 'automation/nameChanged',
        automationId,
        name,
      })
    },

    setAutomationEnabled(automationId, enabled) {
      store.dispatch({
        type: 'automation/enabledChanged',
        automationId,
        enabled,
      })
    },

    changeAutomationTrigger(automationId, trigger) {
      store.dispatch({
        type: 'automation/triggerChanged',
        automationId,
        trigger,
      })
    },

    changeAutomationConditions(automationId, conditions) {
      store.dispatch({
        type: 'automation/conditionsChanged',
        automationId,
        conditions,
      })
    },

    changeAutomationActions(automationId, actions) {
      store.dispatch({
        type: 'automation/actionsChanged',
        automationId,
        actions,
      })
    },

    deleteAutomation(automationId) {
      store.dispatch({
        type: 'automation/deleted',
        automationId,
      })
    },
  }
}
