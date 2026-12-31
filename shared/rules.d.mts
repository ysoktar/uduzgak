import type { TaskEdit, TaskFields } from './task-list.mjs'
export function reject(status: number, message: string): never
export function insideChat(path: Array<string>): boolean
export function checkPlace(path: Array<string>, kind?: string): void
export function taskFields(input: NonNullable<TaskEdit['changes']>, base?: Partial<TaskFields>): TaskFields
