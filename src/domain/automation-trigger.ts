import { validateAutomation } from './automation'

import type { Automation } from './automation'

import type { TaskActivityEntry } from './task-activity'

/** Validate automation definitions once, then preserve declaration order per trigger. */
export function indexAutomationTriggers(automations: ReadonlyArray<Automation>) {
  const byKind = new Map<string, Array<Automation>>()
  for (const automation of automations) {
    validateAutomation(automation)
    if (!automation.enabled) {continue}
    const candidates = byKind.get(automation.trigger.kind)
    if (candidates) {candidates.push(automation)}
    else {byKind.set(automation.trigger.kind, [automation])}
  }
  return (entry: TaskActivityEntry): ReadonlyArray<Automation> => byKind.get(entry.event.kind) ?? []
}
