export type Status = 'todo' | 'doing' | 'done'
export interface TaskFields {
  title: string
  status: Status
  priority?: 'high' | 'low'
  /** Missing when it is nobody's. */
  assignees?: Array<string>
  due?: string
  note?: string
}
export interface Task extends TaskFields {
  id: string
  /** The task this is a subtask of. */
  parent?: string
  /** The heading it is under. Missing above the first one. */
  section?: string
}
export interface Section { id: string; name: string }
export interface List { tasks: Array<Task>; sections: Array<Section> }
export interface NewTask extends TaskFields { subtasks?: Array<NewTask> }
/** Adds, changes, removes or moves one task, or does that to a section. */
export interface TaskEdit {
  add?: NewTask
  id?: string
  /** A null removes the field. */
  changes?: { [Name in keyof TaskFields]?: TaskFields[Name] | null }
  /** Also removes its subtasks. */
  remove?: boolean
  /** Where to move or add it: before a task, or with null to the end of its section. */
  before?: string | null
  /** To the end of the subtasks of this one. A null takes it out of the one it is in. */
  parent?: string | null
  /** To the end of a section. A null is above the first one. */
  section?: string | null
  sections?: { add?: string; id?: string; name?: string; remove?: boolean; before?: string | null }
}
export const maxTitle: number
export const maxSection: number
export const maxNote: number
export function validDate(value: unknown): boolean
export function readTitle(text: string): Omit<TaskFields, 'status' | 'note'>
export function readList(text: string): List
export function editList(text: string, edit: TaskEdit): { text: string; index: number } | undefined
