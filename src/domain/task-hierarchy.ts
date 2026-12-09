/** Collect the union of descendant subtrees in O(tasks + roots), regardless of input order. */
export function collectTaskSubtreeIds(
  tasks: ReadonlyArray<{ id: string; parentTaskId?: string }>,
  roots: ReadonlyArray<string>,
): Set<string> {
  const children = new Map<string, Array<string>>()
  for (const task of tasks) {
    if (task.parentTaskId === undefined) {continue}
    const siblings = children.get(task.parentTaskId)
    if (siblings) {siblings.push(task.id)}
    else {children.set(task.parentTaskId, [task.id])}
  }

  const visited = new Set(roots)
  const pending = [...visited]
  for (let index = 0; index < pending.length; index += 1) {
    for (const child of children.get(pending[index]) ?? []) {
      if (!visited.has(child)) {
        visited.add(child)
        pending.push(child)
      }
    }
  }
  return visited
}
