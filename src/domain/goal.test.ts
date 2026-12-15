import { expect, it } from 'vitest'
import { createGoal, linkGoalTask, setGoalDescription, setGoalValues, unlinkGoalTask } from './goal'
import { summarizeGoalProgress } from './goal-progress'

const input = { id: '  goal-1  ', name: '  Ship beta  ', targetType: 'manual' as const, targetValue: 100, currentValue: 25 }

it('normalizes identity and optional descriptions; edits numbers without mutating the original goal', () => {
  const goal = createGoal(input)
  expect(goal).toEqual({ id: 'goal-1', name: 'Ship beta', targetType: 'manual', targetValue: 100, currentValue: 25 })
  const described = setGoalDescription(goal, '  Reach external users  ')
  expect(described.description).toBe('Reach external users')
  expect(setGoalDescription(described, null)).toEqual(goal)
  expect(setGoalDescription(described, '   ')).toEqual(goal)
  expect(setGoalValues(goal, 200, 80)).toMatchObject({ targetValue: 200, currentValue: 80 })
  expect(goal).toEqual(createGoal(input))
})

it('rejects malformed identity, target type and numeric values', () => {
  expect(() => createGoal({ ...input, id: ' ' })).toThrow('Goal id is required')
  expect(() => createGoal({ ...input, name: ' ' })).toThrow('Goal name is required')
  // @ts-expect-error Verify rejection of unsupported runtime input.
  expect(() => createGoal({ ...input, targetType: 'percent' })).toThrow('Goal target type is invalid')
  for (const targetValue of [-1, Number.POSITIVE_INFINITY]) {
    expect(() => createGoal({ ...input, targetValue })).toThrow('Goal target value must be a finite non-negative number')
  }
  expect(() => createGoal({ ...input, currentValue: Number.NaN })).toThrow('Goal current value must be a finite non-negative number')
})

it('derives manual progress including over-target and zero-target boundaries', () => {
  for (const [currentValue, targetValue, percent] of [[25, 100, 25], [125, 100, 100], [0, 0, 0], [1, 0, 100]]) {
    const goal = createGoal({ ...input, currentValue, targetValue })
    expect(summarizeGoalProgress(goal, [])).toEqual({ targetType: 'manual', currentValue, targetValue, percent })
    expect(goal).toMatchObject({ currentValue, targetValue })
  }
})

it('derives linked completion from ordered task IDs, ignores unrelated tasks, and removes the final link', () => {
  const goal = createGoal({ ...input, targetType: 'linkedTasks', targetValue: 90, currentValue: 80 })
  const first = linkGoalTask(goal, 'task-2')
  const linked = linkGoalTask(first, 'task-1')
  const tasks = [{ id: 'task-1', status: 'done' as const }, { id: 'unrelated', status: 'done' as const }]
  const before = structuredClone({ linked, tasks })
  expect(goal).not.toHaveProperty('linkedTaskIds')
  expect(first.linkedTaskIds).toEqual(['task-2'])
  expect(linked.linkedTaskIds).toEqual(['task-2', 'task-1'])
  expect(summarizeGoalProgress(linked, tasks)).toEqual({ targetType: 'linkedTasks', currentValue: 1, targetValue: 2, percent: 50 })
  expect({ linked, tasks }).toEqual(before)
  const remaining = unlinkGoalTask(linked, 'task-1')
  expect(remaining.linkedTaskIds).toEqual(['task-2'])
  expect(unlinkGoalTask(remaining, 'task-2')).not.toHaveProperty('linkedTaskIds')
})
