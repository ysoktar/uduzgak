import { expect, it } from 'vitest'
import {
  createKnowledgeDocument, renameKnowledgeDocument, setKnowledgeDocumentContent,
  setKnowledgeDocumentKind, linkKnowledgeDocumentToProject, unlinkKnowledgeDocumentFromProject,
  setKnowledgeDocumentSourceOfTruth,
} from './knowledge-document'

const input = { id: '  doc-1  ', title: '  Tunnel plan  ', kind: 'note' as const, content: '  first line\nsecond line  ' }

it('normalizes identity while preserving content exactly; rejects invalid kinds and identities', () => {
  const original = createKnowledgeDocument(input)
  expect(original).toEqual({ id: 'doc-1', title: 'Tunnel plan', kind: 'note', content: input.content })
  expect(renameKnowledgeDocument(original, '  Canonical plan  ')).toEqual({ ...original, title: 'Canonical plan' })
  expect(setKnowledgeDocumentContent(original, '')).toEqual({ ...original, content: '' })
  expect(setKnowledgeDocumentKind(original, 'doc')).toEqual({ ...original, kind: 'doc' })
  expect(() => createKnowledgeDocument({ ...input, id: ' ' })).toThrow('Knowledge document id is required')
  expect(() => createKnowledgeDocument({ ...input, title: ' ' })).toThrow('Knowledge document title is required')
  // @ts-expect-error Verify rejection of unsupported runtime input.
  expect(() => setKnowledgeDocumentKind(original, 'wiki')).toThrow('Knowledge document kind is invalid')
  expect(original).toEqual(createKnowledgeDocument(input))
})

it('updates optional project and source-of-truth metadata without changing the original document', () => {
  const original = createKnowledgeDocument({ ...input, projectId: '  project-1  ', sourceOfTruth: true })
  const linked = linkKnowledgeDocumentToProject(original, '  project-2  ')
  expect(linked).toEqual({ ...original, projectId: 'project-2' })
  expect(unlinkKnowledgeDocumentFromProject(linked)).not.toHaveProperty('projectId')
  expect(() => linkKnowledgeDocumentToProject(original, ' ')).toThrow('Knowledge document Project id is required')
  const cleared = setKnowledgeDocumentSourceOfTruth(original, false)
  expect(cleared).not.toHaveProperty('sourceOfTruth')
  expect(setKnowledgeDocumentSourceOfTruth(cleared, true)).toEqual(original)
  expect(original).toMatchObject({ projectId: 'project-1', sourceOfTruth: true })
})
