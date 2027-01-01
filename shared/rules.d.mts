import type { List, TaskEdit } from './task-list.mjs'
export function reject(status: number, message: string): never
export function insideChat(path: Array<string>): boolean
export function checkPlace(path: Array<string>, kind?: string): void
export function changeList(text: string, edit: TaskEdit): { text: string; answer: List & { id?: string } }
