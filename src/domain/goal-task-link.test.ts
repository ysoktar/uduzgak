import { describe, expect, it } from 'vitest'

import { linkGoalTask as domainLinkGoalTask } from './goal'
import { createGoal } from './goal'

const linkGoalTask = domainLinkGoalTask

function goal() {
  return createGoal({
    id: 'goal-1',
    name: 'Ship beta',
    targetType: 'linkedTasks',
    targetValue: 3,
    currentValue: 0,
  })
}

describe('Goal Task linkage domain', () => {
  it('links a Task immutably and preserves insertion order', () => {

    const current = goal()
    const first = linkGoalTask(current, 'task-2')
    const second = linkGoalTask(first, 'task-1')

    expect(current).not.toHaveProperty('linkedTaskIds')
    expect(first.linkedTaskIds).toEqual(['task-2'])
    expect(second.linkedTaskIds).toEqual(['task-2', 'task-1'])
  })
})
