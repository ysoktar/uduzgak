import type { List, NewTask, Task, TaskEdit } from '../shared/task-list.mjs'
import { change, read } from './api'
import type { Node } from './api'
import { parentOf } from './paths'
import type { Edit } from './tasks'
import type { Workspace } from './workspace'

/** The ID of a task contains its title. These numbers stay the same when it changes, so its field and its menus stay open. */
class TaskKeys {
  private keys = new Map<string, number>()
  private last = 0
  of(id: string) {
    const key = this.keys.get(id) ?? ++this.last
    this.keys.set(id, key)
    return key
  }
  /** The present ID. */
  idOf(key: number) {return [...this.keys].find(([, other]) => other === key)?.[0]}
  rename(from: string, to: string) {
    const key = this.of(from)
    this.keys.delete(from)
    this.keys.set(to, key)
  }
}

/** A task with everything below it, and where it is, so that deleting it can be undone. */
function rescue(tasks: Array<Task>, id?: string): TaskEdit | undefined {
  const task = tasks.find(other => other.id === id)
  if (!task) {return undefined}
  const withSubtasks = ({ id: own, parent: _, section: __, ...fields }: Task): NewTask =>
    ({ ...fields, subtasks: tasks.flatMap(other => other.parent === own ? [withSubtasks(other)] : []) })
  const siblings = tasks.filter(({ parent, section }) => parent === task.parent && section === task.section)
  const next = siblings[siblings.indexOf(task) + 1]?.id
  return { add: withSubtasks(task), ...next ? { before: next } : task.parent ? { parent: task.parent } : { section: task.section ?? null } }
}

/** Sends one change after the other, because a change of the title also changes the ID that the next one needs. */
export function createEdits(path: string, set: (list: List) => void, { perform, notify }: Pick<Workspace, 'perform' | 'notify'>) {
  const keys = new TaskKeys()
  let queue: Promise<unknown> = Promise.resolve()

  async function apply(body: TaskEdit) {
    const { id, ...list } = await change('list', path, body)
    if (body.changes && body.id && id && id !== body.id) {keys.rename(body.id, id)}
    set(list)
    return id ?? body.id ?? ''
  }
  async function send(body: TaskEdit) {
    let changed: string | undefined
    let undo: TaskEdit | undefined
    await perform(async () => {
      if (body.remove) {undo = rescue((await read('list', path)).tasks, body.id)}
      changed = await apply(body)
    })
    const again = undo
    if (changed !== undefined && again?.add) {
      notify('Deleted “' + again.add.title + '”.', async () => {
        await apply(again)
        return {}
      })
    }
    return changed
  }
  const edit: Edit = body => {
    const [id, before, parent] = [body.id, body.before, body.parent].map(known => known ? keys.of(known) : undefined)
    const sent = queue.then(() => send({
      ...body, ...(id && { id: keys.idOf(id) ?? body.id }), ...(before && { before: keys.idOf(before) ?? body.before }),
      ...(parent && { parent: keys.idOf(parent) ?? body.parent }),
    }))
    queue = sent.catch(() => undefined)
    return sent
  }
  return { edit, keyOf: ({ id }: Task) => keys.of(id) }
}

/** You and everyone in the folder of a list. */
export async function readNames(node: Node, me: string) {
  const people = await read('people', parentOf(node.path)).catch(() => undefined)
  const members = people ? [people.owner, ...people.members.flatMap(member => member.access === 'none' ? [] : [member.username])] : []
  return [...new Set([me, ...members])]
}
