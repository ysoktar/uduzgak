import { expect, it } from 'vitest'
import { collectTaskSubtreeIds } from './task-hierarchy'

it('collects overlapping roots in a deep, reverse-ordered hierarchy without recursion', () => {
  const tasks = Array.from({ length: 10_000 }, (_, i) => ({
    id: String(i),
    parentTaskId: i === 0 ? undefined : String(i - 1),
  })).reverse()
  expect(collectTaskSubtreeIds([...tasks, { id: 'unrelated', parentTaskId: undefined }], ['0', '5000']))
    .toEqual(new Set(tasks.map(task => task.id)))
})
