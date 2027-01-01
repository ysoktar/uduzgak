import { expect, it } from 'vitest'
import { editList, readList } from './task-list.mjs'

const parseTasks = list => readList(list).tasks

const text = `# Prototype

- [ ] Order motors !high @ada due:2027-01-08
    Ask for the 12 V version.

    Two per wheel.
- [/] Test the battery
- [x] Pick a frame

Keep this line.
`

it('reads tasks from a Markdown checklist', () => {
  expect(parseTasks(text)).toEqual([
    { id: '1:Order motors', title: 'Order motors', status: 'todo', priority: 'high', assignees: ['ada'], due: '2027-01-08',
      note: 'Ask for the 12 V version.\n\nTwo per wheel.' },
    { id: '1:Test the battery', title: 'Test the battery', status: 'doing', note: undefined },
    { id: '1:Pick a frame', title: 'Pick a frame', status: 'done', note: undefined },
  ])
})

it('keeps every other line when a task changes, moves or goes away', () => {
  const changed = editList(text, { id: '1:Order motors', changes: { status: 'done', due: undefined, note: 'Bought.' } }).text
  expect(changed).toContain('# Prototype\n\n- [x] Order motors !high @ada\n    Bought.\n- [/] Test')
  expect(changed).toContain('\nKeep this line.\n')
  const moved = editList(text, { id: '1:Order motors', before: null })
  expect(parseTasks(moved.text).map(task => task.title)).toEqual(['Test the battery', 'Pick a frame', 'Order motors'])
  expect(parseTasks(moved.text)[2].note).toContain('Two per wheel.')
  expect(moved.index).toBe(2)
  const back = editList(moved.text, { id: '1:Order motors', before: '1:Test the battery' })
  expect(back).toEqual({ text, index: 0 })
  expect(editList(text, { id: '1:Order motors', remove: true }).text).toBe('# Prototype\n\n- [/] Test the battery\n- [x] Pick a frame\n\nKeep this line.\n')
})

it('tells tasks with the same title apart and reports missing ones', () => {
  const twins = '- [ ] Call\n- [ ] Call\n'
  expect(editList(twins, { id: '2:Call', changes: { status: 'done' } }).text).toBe('- [ ] Call\n- [x] Call\n')
  expect(editList(twins, { id: '3:Call', remove: true })).toBeUndefined()
  expect(editList(twins, { id: '1:Call', before: '9:Gone' })).toBeUndefined()
})

it('keeps a checkbox in a note inside the note', () => {
  const written = editList('', { add: { title: 'Pack', status: 'todo', note: '- [ ] Socks\n  - [x] Shoes' } }).text
  expect(parseTasks(written)).toEqual([{ id: '1:Pack', title: 'Pack', status: 'todo', note: '- [ ] Socks\n  - [x] Shoes' }])
})

it('leaves text that only looks like a tag in the title', () => {
  expect(parseTasks('- [ ] Mail @bob @ada\n- [ ] Pay due:2027-13-40\n- [ ] !high\n').map(({ title, assignees }) => [title, assignees]))
    .toEqual([['Mail', ['bob', 'ada']], ['Pay due:2027-13-40', undefined], ['!high', undefined]])
})

it('keeps Windows line endings', () => {
  expect(editList('Top\r\n- [ ] A\r\n', { add: { title: 'B', status: 'todo' } }).text).toBe('Top\r\n- [ ] A\r\n- [ ] B\r\n')
})

it('adds a task before another one, or at the end when that one is gone', () => {
  const add = { title: 'New', status: 'todo' }
  const text = '- [ ] A\n- [ ] B\n    - [ ] B1\n'
  expect(editList(text, { add, before: '1:B' })).toEqual({ text: '- [ ] A\n- [ ] New\n- [ ] B\n    - [ ] B1\n', index: 1 })
  expect(editList(text, { add, before: '1:B1' }).text).toBe('- [ ] A\n- [ ] B\n    - [ ] New\n    - [ ] B1\n')
  expect(editList(text, { add, before: '1:Gone' })).toEqual({ text: text + '- [ ] New\n', index: 3 })
})

it('keeps several people on one task, in their order', () => {
  const text = '- [ ] Lift it @bob @ada due:2027-01-08\n'
  expect(parseTasks(text)[0]).toMatchObject({ title: 'Lift it', assignees: ['bob', 'ada'] })
  expect(editList(text, { id: '1:Lift it', changes: { assignees: ['bob', 'ada', 'cem'] } }).text).toBe('- [ ] Lift it @bob @ada @cem due:2027-01-08\n')
  expect(editList(text, { id: '1:Lift it', changes: { assignees: undefined } }).text).toBe('- [ ] Lift it due:2027-01-08\n')
})

const plan = `- [ ] Loose

## Build

- [/] Frame
    Steel.
    - [x] Cut
    - [ ] Weld
        - [ ] Buy rods
- [ ] Wheels

## Test

Outside only.
`

it('reads subtasks and sections', () => {
  const { tasks, sections } = readList(plan)
  expect(sections).toEqual([{ id: '1:Build', name: 'Build' }, { id: '1:Test', name: 'Test' }])
  expect(tasks.map(({ title, parent, section }) => [title, parent, section])).toEqual([
    ['Loose', undefined, undefined], ['Frame', undefined, '1:Build'], ['Cut', '1:Frame', '1:Build'], ['Weld', '1:Frame', '1:Build'],
    ['Buy rods', '1:Weld', '1:Build'], ['Wheels', undefined, '1:Build'],
  ])
  expect(tasks[1].note).toBe('Steel.')
})

it('adds to a section, above the first one, and below another task', () => {
  const add = { title: 'New', status: 'todo' }
  expect(editList(plan, { add }).text).toBe(plan.replace('Loose\n', 'Loose\n- [ ] New\n'))
  expect(editList(plan, { add, section: '1:Build' })).toEqual({ text: plan.replace('Wheels\n', 'Wheels\n- [ ] New\n'), index: 6 })
  expect(editList(plan, { add, section: '1:Test' }).text).toBe(plan + '- [ ] New\n')
  expect(editList(plan, { add, parent: '1:Frame' }).text).toBe(plan.replace('rods\n', 'rods\n    - [ ] New\n'))
  expect(editList(plan, { add, parent: '1:Wheels' }).text).toBe(plan.replace('Wheels\n', 'Wheels\n    - [ ] New\n'))
  expect(editList('## Empty\n', { add, section: '1:Empty' })).toEqual({ text: '## Empty\n\n- [ ] New\n', index: 0 })
  expect(editList('## Empty\n', { add }).text).toBe('- [ ] New\n\n## Empty\n')
})

it('moves and removes a task together with its subtasks', () => {
  const moved = editList(plan, { id: '1:Frame', section: null })
  expect(moved.text).toBe(`- [ ] Loose
- [/] Frame
    Steel.
    - [x] Cut
    - [ ] Weld
        - [ ] Buy rods

## Build

- [ ] Wheels

## Test

Outside only.
`)
  expect(editList(moved.text, { id: '1:Frame', before: '1:Wheels' }).text).toBe(plan)
  const out = editList(plan, { id: '1:Weld', parent: null }).text
  expect(out).toContain('    - [x] Cut\n- [ ] Weld\n    - [ ] Buy rods\n- [ ] Wheels')
  expect(editList(out, { id: '1:Weld', parent: '1:Frame' }).text).toBe(plan)
  expect(editList(plan, { id: '1:Frame', before: '1:Weld' }).text).toBe(plan)
  expect(editList(plan, { id: '1:Frame', parent: '1:Frame' }).text).toBe(plan)
  const gone = editList(plan, { id: '1:Frame', remove: true }).text
  expect(gone).toContain('## Build\n\n- [ ] Wheels\n')
  const subtasks = [{ title: 'Cut', status: 'done' }, { title: 'Weld', status: 'todo', subtasks: [{ title: 'Buy rods', status: 'todo' }] }]
  expect(editList(gone, { add: { title: 'Frame', status: 'doing', note: 'Steel.', subtasks }, before: '1:Wheels' }).text).toBe(plan)
})

it('adds, renames, moves and removes sections', () => {
  const added = editList('- [ ] A\n', { sections: { add: 'Later' } }).text
  expect(added).toBe('- [ ] A\n\n## Later\n')
  expect(editList('', { sections: { add: 'First' } }).text).toBe('## First\n')
  expect(editList(plan, { sections: { id: '1:Build', name: 'Make $1' } }).text).toBe(plan.replace('## Build', '## Make $1'))
  const moved = editList(plan, { sections: { id: '1:Test', before: '1:Build' } }).text
  expect(moved).toMatch(/^- \[ \] Loose\n\n## Test\n\nOutside only\.\n\n## Build\n\n- \[\/\] Frame/)
  expect(editList(moved, { sections: { id: '1:Test', before: null } }).text).toBe(plan)
  const less = readList(editList(plan, { sections: { id: '1:Build', remove: true } }).text)
  expect(less.tasks).toHaveLength(6)
  expect(less.sections).toHaveLength(1)
  expect(editList(plan, { sections: { id: '1:Gone', remove: true } })).toBeUndefined()
})
