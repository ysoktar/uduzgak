import type { TaskPriority, TaskStatus } from './task'

export interface AutomationIdentity {
  id: string
  name: string
  enabled: boolean
}

export interface CreateAutomationIdentityInput {
  id: string
  name: string
  enabled: boolean
}

export type AutomationTrigger =
  | { kind: 'task.created' }
  | { kind: 'task.statusChanged' }
  | { kind: 'task.priorityChanged' }
  | { kind: 'task.dueDateChanged' }
  | { kind: 'task.archived' }
  | { kind: 'task.restored' }

export type AutomationCondition =
  | { kind: 'project'; projectId: string }
  | { kind: 'status'; status: TaskStatus }
  | { kind: 'priority'; priority: TaskPriority }
  | { kind: 'dueDate.present'; present: boolean }
  | { kind: 'tag'; tagId: string }

export type AutomationAction =
  | { kind: 'status.set'; status: TaskStatus }
  | { kind: 'priority.set'; priority: TaskPriority }
  | { kind: 'project.move'; projectId: string }
  | { kind: 'list.move'; listId: string }
  | { kind: 'task.archive' }

export interface Automation extends AutomationIdentity {
  trigger: AutomationTrigger
  conditions: Array<AutomationCondition>
  actions: Array<AutomationAction>
}

export interface CreateAutomationInput extends CreateAutomationIdentityInput {
  trigger: AutomationTrigger
  conditions?: Array<AutomationCondition>
  actions?: Array<AutomationAction>
}

function normalizeReference(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(message)
  }

  return value.trim()
}

function isTaskStatus(value: unknown): value is TaskStatus {
  return value === 'todo' || value === 'doing' || value === 'done'
}

function isTaskPriority(value: unknown): value is TaskPriority {
  return value === 'low' || value === 'normal' || value === 'high'
}

function normalizeTrigger(trigger: AutomationTrigger): AutomationTrigger
function normalizeTrigger(trigger: unknown): AutomationTrigger
function normalizeTrigger(trigger: unknown): AutomationTrigger {
  if (typeof trigger !== 'object' || trigger === null || !('kind' in trigger)) {
    throw new Error('Automation trigger is invalid')
  }
  switch (trigger.kind) {
    case 'task.created':
    case 'task.statusChanged':
    case 'task.priorityChanged':
    case 'task.dueDateChanged':
    case 'task.archived':
    case 'task.restored':
      return { kind: trigger.kind }

    default:
      throw new Error('Automation trigger is invalid')
  }
}

function normalizeCondition(condition: AutomationCondition): AutomationCondition
function normalizeCondition(condition: unknown): AutomationCondition
function normalizeCondition(condition: unknown): AutomationCondition {
  if (typeof condition !== 'object' || condition === null || !('kind' in condition)) {
    throw new Error('Automation condition is invalid')
  }
  switch (condition.kind) {
    case 'project':
      return {
        kind: 'project',
        projectId: normalizeReference(
          'projectId' in condition ? condition.projectId : undefined,
          'Automation project condition requires a project id',
        ),
      }

    case 'status':
      if (!('status' in condition) || !isTaskStatus(condition.status)) {
        throw new Error('Automation status condition is invalid')
      }
      return { kind: 'status', status: condition.status }

    case 'priority':
      if (!('priority' in condition) || !isTaskPriority(condition.priority)) {
        throw new Error('Automation priority condition is invalid')
      }
      return { kind: 'priority', priority: condition.priority }

    case 'dueDate.present':
      if (!('present' in condition) || typeof condition.present !== 'boolean') {
        throw new Error('Automation due-date condition is invalid')
      }
      return { kind: 'dueDate.present', present: condition.present }

    case 'tag':
      return {
        kind: 'tag',
        tagId: normalizeReference(
          'tagId' in condition ? condition.tagId : undefined,
          'Automation tag condition requires a tag id',
        ),
      }

    default:
      throw new Error('Automation condition is invalid')
  }
}

function normalizeAction(action: AutomationAction): AutomationAction
function normalizeAction(action: unknown): AutomationAction
function normalizeAction(action: unknown): AutomationAction {
  if (typeof action !== 'object' || action === null || !('kind' in action)) {
    throw new Error('Automation action is invalid')
  }
  switch (action.kind) {
    case 'status.set':
      if (!('status' in action) || !isTaskStatus(action.status)) {
        throw new Error('Automation status action is invalid')
      }
      return { kind: 'status.set', status: action.status }

    case 'priority.set':
      if (!('priority' in action) || !isTaskPriority(action.priority)) {
        throw new Error('Automation priority action is invalid')
      }
      return { kind: 'priority.set', priority: action.priority }

    case 'project.move':
      return {
        kind: 'project.move',
        projectId: normalizeReference(
          'projectId' in action ? action.projectId : undefined,
          'Automation project action requires a project id',
        ),
      }

    case 'list.move':
      return {
        kind: 'list.move',
        listId: normalizeReference(
          'listId' in action ? action.listId : undefined,
          'Automation list action requires a list id',
        ),
      }

    case 'task.archive':
      return { kind: 'task.archive' }

    default:
      throw new Error('Automation action is invalid')
  }
}

export function createAutomationIdentity(
  input: CreateAutomationIdentityInput,
): AutomationIdentity {
  const id = input.id.trim()
  const name = input.name.trim()

  if (!id) {
    throw new Error('Automation id is required')
  }

  if (!name) {
    throw new Error('Automation name is required')
  }

  if (typeof input.enabled !== 'boolean') {
    throw new Error('Automation enabled state must be boolean')
  }

  return {
    id,
    name,
    enabled: input.enabled,
  }
}

export function createAutomation(input: CreateAutomationInput): Automation {
  return {
    ...createAutomationIdentity(input),
    trigger: normalizeTrigger(input.trigger),
    conditions: (input.conditions ?? []).map(normalizeCondition),
    actions: (input.actions ?? []).map(normalizeAction),
  }
}

export function validateAutomation(automation: Automation): void
export function validateAutomation(automation: unknown): asserts automation is Automation
export function validateAutomation(automation: unknown): asserts automation is Automation {
  if (typeof automation !== 'object' || automation === null ||
    !('id' in automation) || typeof automation.id !== 'string' ||
    !('name' in automation) || typeof automation.name !== 'string' ||
    !('enabled' in automation) || typeof automation.enabled !== 'boolean' ||
    !('trigger' in automation)) {
    throw new Error('Automation record is invalid')
  }
  createAutomationIdentity({ id: automation.id, name: automation.name, enabled: automation.enabled })
  normalizeTrigger(automation.trigger)

  if (!('conditions' in automation) || !Array.isArray(automation.conditions)) {
    throw new Error('Automation conditions must be an array')
  }
  if (!('actions' in automation) || !Array.isArray(automation.actions)) {
    throw new Error('Automation actions must be an array')
  }
  for (const condition of automation.conditions) {normalizeCondition(condition)}
  for (const action of automation.actions) {normalizeAction(action)}
}

export function renameAutomation(
  automation: Automation,
  nextName: string,
): Automation {
  validateAutomation(automation)
  const identity = createAutomationIdentity({
    id: automation.id,
    name: nextName,
    enabled: automation.enabled,
  })

  return {
    ...automation,
    name: identity.name,
  }
}

export function setAutomationEnabled(
  automation: Automation,
  enabled: boolean,
): Automation {
  validateAutomation(automation)

  if (typeof enabled !== 'boolean') {
    throw new Error('Automation enabled state must be boolean')
  }

  return {
    ...automation,
    enabled,
  }
}

export function setAutomationTrigger(
  automation: Automation,
  trigger: AutomationTrigger,
): Automation {
  validateAutomation(automation)

  return {
    ...automation,
    trigger: normalizeTrigger(trigger),
  }
}

export function setAutomationConditions(
  automation: Automation,
  conditions: Array<AutomationCondition>,
): Automation {
  validateAutomation(automation)

  if (!Array.isArray(conditions)) {
    throw new Error('Automation conditions must be an array')
  }

  return {
    ...automation,
    conditions: conditions.map(normalizeCondition),
  }
}

export function setAutomationActions(
  automation: Automation,
  actions: Array<AutomationAction>,
): Automation {
  validateAutomation(automation)

  if (!Array.isArray(actions)) {
    throw new Error('Automation actions must be an array')
  }

  return {
    ...automation,
    actions: actions.map(normalizeAction),
  }
}
