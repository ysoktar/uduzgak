import { expect, it } from 'vitest'
import { createArea, renameArea } from './area'
import { createPerson, renamePerson } from './person'
import { createTag, renameTag } from './tag'

it('creates and renames named metadata immutably and rejects blank names', () => {
  const now = '2026-09-04T08:10:00.000Z'
  for (const [kind, create, rename, original, changed] of [
    ['Area', createArea, renameArea, 'Engineering', 'Robotics'],
    ['Person', createPerson, renamePerson, 'Ada Lovelace', 'Grace Hopper'],
    ['Tag', createTag, renameTag, 'Safety', 'Camera'],
  ] as const) {
    const input = { id: kind.toLowerCase(), name: `  ${original}  `, now }
    const entity = create(input)
    expect(entity, kind).toEqual({ id: input.id, name: original, createdAt: now })
    expect(() => create({ ...input, name: '   ' })).toThrow(`${kind} name is required`)
    expect(rename(entity, `  ${changed}  `), kind).toEqual({ ...entity, name: changed })
    expect(entity.name, kind).toBe(original)
    expect(() => rename(entity, '   ')).toThrow(`${kind} name is required`)
  }
})
