/**
 * A .list file is a Markdown checklist:
 *
 *   - [ ] Order motors !high @ada due:2027-01-08
 *       Ask for the 12 V version.
 *   - [/] Test the battery @ada @bob
 *       - [x] Charge it
 *
 *   ## Later
 *
 *   - [ ] Pick a frame
 *
 * Indented tasks are subtasks, and headings start sections. Other lines stay as they are.
 */
const taskLine = /^(\s*)[-*+] \[([ xX/])\] (.*\S)\s*$/
const heading = /^#{2,6}\s+(.*\S)\s*$/
const tag = /^(.*\S)\s+(?:!(high|low)|@([a-z0-9][a-z0-9._-]{2,31})|due:(\d{4}-\d{2}-\d{2}))$/
const marks = { todo: ' ', doing: '/', done: 'x' }
const statusOf = { ' ': 'todo', '/': 'doing', x: 'done' }

export const maxTitle = 300
export const maxSection = 100
export const maxNote = 10_000

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {return false}
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Reads "!high", "@name" and "due:2027-01-08" from the end of a title. */
export function readTitle(text) {
  const fields = {}
  let title = text
  for (;;) {
    const match = tag.exec(title)
    if (!match) {break}
    const [, rest, priority, person, due] = match
    if ((priority && fields.priority) || (person && fields.assignees?.includes(person)) || (due && (fields.due || !validDate(due)))) {break}
    if (priority) {fields.priority = priority}
    // It reads from the end, and the first one stays the first.
    if (person) {fields.assignees = [person, ...fields.assignees ?? []]}
    if (due) {fields.due = due}
    title = rest
  }
  return { title, ...fields }
}

function writeTask({ title, status, priority, assignees = [], due, note }, indent = '') {
  const tags = [priority && '!' + priority, ...assignees.map(name => '@' + name), due && 'due:' + due].filter(Boolean)
  const lines = [indent + '- [' + marks[status] + '] ' + [title, ...tags].join(' ')]
  for (const line of note ? note.split('\n') : []) {
    // A checkbox inside a note must not turn into a task.
    lines.push(line.trim() ? indent + '    ' + line.replace(/^(\s*[-*+] )\[(?=[ xX/]\] )/, String.raw`$1\[`) : '')
  }
  return lines
}

function readNote(lines) {
  const width = Math.min(...lines.filter(line => line.trim()).map(line => line.search(/\S/)))
  return lines.map(line => line.slice(width).replace(/^(\s*[-*+] )\\\[/, '$1[')).join('\n')
}

/** IDs survive changes to anything but the title. */
function counter() {
  const seen = new Map()
  return title => {
    const nth = (seen.get(title) ?? 0) + 1
    seen.set(title, nth)
    return nth + ':' + title
  }
}

/** Each task with its lines. They end at "end", and those of its subtasks at "last". */
function locate(lines) {
  const [taskId, sectionId] = [counter(), counter()]
  const tasks = []
  const sections = []
  /** The tasks that the next line could belong to. */
  let around = []
  for (let index = 0; index < lines.length; index++) {
    const name = heading.exec(lines[index])?.[1]
    if (name) {
      sections.push({ section: { id: sectionId(name), name }, index })
      around = []
      continue
    }
    const match = taskLine.exec(lines[index])
    if (!match) {continue}
    const [, indent, mark, text] = match
    let end = index + 1
    for (let next = end; next < lines.length; next++) {
      if (!lines[next].trim()) {continue}
      if (lines[next].search(/\S/) <= indent.length || taskLine.test(lines[next])) {break}
      end = next + 1
    }
    around = around.filter(entry => entry.indent.length < indent.length)
    for (const entry of around) {entry.last = end}
    const fields = readTitle(text)
    const note = end > index + 1 ? readNote(lines.slice(index + 1, end)) : undefined
    const task = {
      id: taskId(fields.title), status: statusOf[mark.toLowerCase()], ...fields, note,
      parent: around.at(-1)?.task.id, section: sections.at(-1)?.section.id,
    }
    const entry = { task, indent, index, end, last: end }
    tasks.push(entry)
    around.push(entry)
    index = end - 1
  }
  return { tasks, sections }
}

export function readList(text) {
  const { tasks, sections } = locate(text.split(/\r?\n/))
  return { tasks: tasks.map(({ task }) => task), sections: sections.map(({ section }) => section) }
}

function writeTree({ subtasks = [], ...task }, indent) {
  return [...writeTask(task, indent), ...subtasks.flatMap(subtask => writeTree(subtask, indent + '    '))]
}

/** Before a line, without the empty lines there. */
function trimmed(lines, at) {
  let end = at
  while (end > 0 && !lines[end - 1].trim()) {end--}
  return end
}

/** The line after the last task of a section. No section means the tasks above the first heading. */
function endOf(lines, { tasks, sections }, id) {
  const last = tasks.findLast(({ task }) => task.section === id && task.parent === undefined)
  if (last) {return last.last}
  const at = id === undefined ? -1 : sections.findIndex(({ section }) => section.id === id)
  return trimmed(lines, sections[at + 1]?.index ?? lines.length)
}

/** Where a task goes, and how far in. Returns nothing when what it should go to is gone. */
function findPlace(lines, list, { before, parent, section }) {
  const find = id => list.tasks.find(({ task }) => task.id === id)
  if (typeof before === 'string') {
    const next = find(before)
    return next && { at: next.index, indent: next.indent }
  }
  if (typeof parent === 'string') {
    const above = find(parent)
    return above && { at: above.last, indent: list.tasks.find(({ task }) => task.parent === parent)?.indent ?? above.indent + '    ' }
  }
  if (typeof section === 'string' && !list.sections.some(entry => entry.section.id === section)) {return undefined}
  return { at: endOf(lines, list, section ?? undefined), indent: '' }
}

/** Returns the line it is at. */
function insert(lines, at, block) {
  // A heading needs some air on both sides, and a file ends with a line break.
  const start = heading.test(lines[at - 1] ?? '') ? at + 1 : at
  lines.splice(at, 0, ...start > at ? [''] : [], ...block)
  const end = start + block.length
  if (heading.test(lines[end] ?? '')) {lines.splice(end, 0, '')}
  if (lines.at(-1) !== '') {lines.push('')}
  return start
}

function changeTask(lines, { add, id, changes, remove, ...to }) {
  const list = locate(lines)
  if (add) {
    // Also when the place for it is gone: what someone typed must not get lost.
    const { at, indent } = findPlace(lines, list, to) ?? findPlace(lines, list, {})
    return insert(lines, at, writeTree(add, indent))
  }
  const entry = list.tasks.find(({ task }) => task.id === id)
  if (!entry) {return undefined}
  const { task, index, end, last, indent } = entry
  if (remove) {
    lines.splice(index, last - index)
    return -1
  }
  if (changes) {
    lines.splice(index, end - index, ...writeTask({ ...task, ...changes }, indent))
    return index
  }
  const above = list.tasks.find(other => other.task.id === task.parent)
  const place = to.parent === null && above ? { at: above.last, indent: above.indent }
    : findPlace(lines, list, to.before === null ? { section: task.section } : to)
  if (!place) {return undefined}
  // It cannot go inside itself.
  if (to.parent === id || (place.at > index && place.at < last)) {return index}
  const block = lines.splice(index, last - index).map(line => line.startsWith(indent) && line.trim() ? place.indent + line.slice(indent.length) : line)
  return insert(lines, place.at > index ? place.at - block.length : place.at, block)
}

function changeSection(lines, { add, id, name, remove, before }) {
  const { sections } = locate(lines)
  const indexOf = wanted => wanted ? sections.find(({ section }) => section.id === wanted)?.index : lines.length
  const put = (at, block) => {
    const start = trimmed(lines, at)
    lines.splice(start, at - start, ...start ? [''] : [], ...block, '')
  }
  if (add) {
    put(indexOf(before) ?? lines.length, ['## ' + add])
    return true
  }
  const at = sections.findIndex(({ section }) => section.id === id)
  if (at < 0) {return false}
  const { index } = sections[at]
  if (name) {lines[index] = lines[index].replace(/^(#+\s+).*$/, (_, marks_) => marks_ + name)}
  else if (remove) {
    // Its tasks stay, and belong to the section above from now on.
    const next = lines[index + 1]?.trim() === '' ? 2 : 1
    lines.splice(index, next)
  } else {
    const target = indexOf(before)
    if (target === undefined) {return false}
    const end = sections[at + 1]?.index ?? lines.length
    if (target >= index && target <= end) {return true}
    const block = lines.slice(index, trimmed(lines, end))
    lines.splice(index, end - index)
    put(target > index ? target - (end - index) : target, block)
  }
  return true
}

/** Applies an edit. Returns the new text and which task changed, or nothing when the task or section is gone. */
export function editList(text, { sections, ...edit }) {
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  const line = sections ? changeSection(lines, sections) && -1 : changeTask(lines, edit)
  if (line === undefined || line === false) {return undefined}
  const index = locate(lines).tasks.findIndex(entry => entry.index === line)
  return { text: lines.join(newline), index }
}
