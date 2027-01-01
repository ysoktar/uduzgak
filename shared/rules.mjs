import { kindOf, peopleFile } from './file-kinds.mjs'
import { editList, maxNote, maxSection, maxTitle, readList, readTitle, validDate } from './task-list.mjs'

/** What holds for items wherever they are kept: on a server, or in a folder on someone's computer. */

const maxDepth = 12

/** Stops an operation. The message is shown to the person, so say what to do next. */
export function reject(status, message) {
  throw Object.assign(new Error(message), { status })
}

/** Paths start with the root folder's own name. */
export function insideChat(path) {
  return path.slice(1, -1).some(name => kindOf(name) === 'chat')
}

/** Rules for a new or moved item's path. */
export function checkPlace(path, kind) {
  const name = path.at(-1)
  if (path.length < 2 || insideChat(path)) {reject(400, 'Choose a folder.')}
  if (path.length > maxDepth) {reject(400, 'Folders can be nested up to ' + (maxDepth - 1) + ' levels.')}
  if (name.toLowerCase() === peopleFile.toLowerCase() ? name !== peopleFile : kindOf(name) === 'people') {
    reject(400, 'The access file is always called ' + peopleFile + '.')
  }
  if (name === peopleFile && path.length < 3) {reject(400, 'Share a folder inside the root folder instead.')}
  if (kind === 'folder' && kindOf(name) !== 'file') {reject(400, 'A folder name cannot end in a file type like .list.')}
}

/** Checks what someone typed or chose for a task. */
const maxAssignees = 20

function taskFields(input, base = {}) {
  const fields = { ...base }
  if (input.title !== undefined) {
    const title = typeof input.title === 'string' ? input.title.replaceAll(/\s+/g, ' ').trim() : ''
    if (!title || title.length > maxTitle) {reject(400, 'A task needs a title of up to ' + maxTitle + ' characters.')}
    Object.assign(fields, readTitle(title))
  }
  const checks = {
    status: value => ['todo', 'doing', 'done'].includes(value),
    priority: value => value === null || value === 'high' || value === 'low',
    assignees: value => value === null || (Array.isArray(value) && value.length <= maxAssignees && new Set(value).size === value.length &&
      value.every(name => typeof name === 'string' && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(name))),
    due: value => value === null || validDate(value),
    note: value => typeof value === 'string' && value.length <= maxNote,
  }
  for (const [name, valid] of Object.entries(checks)) {
    if (input[name] === undefined) {continue}
    if (!valid(input[name])) {reject(400, 'That is not a valid task.')}
    fields[name] = name === 'assignees' && !input.assignees?.length ? undefined : name === 'note' ? input.note.replaceAll('\r\n', '\n').trimEnd() : input[name] ?? undefined
  }
  return fields
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readNewTask(input, depth = 0) {
  const { subtasks } = isObject(input) ? input : {}
  if (!isObject(input) || input.title === undefined || (subtasks !== undefined && !Array.isArray(subtasks)) || depth > 8) {reject(400, 'That is not a valid task.')}
  return { ...taskFields(input, { status: 'todo' }), subtasks: subtasks?.map(subtask => readNewTask(subtask, depth + 1)) }
}

function readSectionName(value) {
  const name = typeof value === 'string' ? value.replaceAll(/\s+/g, ' ').trim() : ''
  if (!name || name.length > maxSection) {reject(400, 'A section needs a name of up to ' + maxSection + ' characters.')}
  return name
}

function isPlace(value) {
  return value === undefined || value === null || typeof value === 'string'
}

function readListEdit({ add, id, changes, remove, before, parent, section, sections }) {
  const valid = [before, parent, section].every(isPlace) && (sections ? isObject(sections) && isPlace(sections.before) && (sections.add !== undefined || typeof sections.id === 'string')
    : add ? isObject(add) : typeof id === 'string' && (remove === true || isObject(changes) || [before, parent, section].some(value => value !== undefined)))
  if (!valid) {reject(400, 'That change is not valid.')}
  return {
    id, remove, before, parent, section, add: add && readNewTask(add), changes: changes && taskFields(changes),
    sections: sections && {
      ...sections, add: sections.add === undefined ? undefined : readSectionName(sections.add),
      name: sections.name === undefined ? undefined : readSectionName(sections.name),
    },
  }
}

/** Applies what someone asked for to the text of a .list file, and answers with the new list. */
export function changeList(text, input) {
  const result = editList(text, readListEdit(input))
  if (!result) {reject(404, 'Someone else changed or removed this.')}
  const list = readList(result.text)
  return { text: result.text, answer: { ...list, id: list.tasks[result.index]?.id } }
}
