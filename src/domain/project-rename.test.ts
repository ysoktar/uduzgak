import { describe, expect, it } from 'vitest'

import { createProject, renameProject as domainRenameProject } from './project'

const project = createProject({
  id: 'project-1',
  name: 'Robotics Research',
  now: '2026-09-03T04:30:00.000Z',
})

describe('renameProject', () => {
  it('returns a renamed project without mutating the original project', () => {
    const renameProject = domainRenameProject

    const renamed = renameProject(project, '  Autonomy Lab  ')

    expect(renamed?.name).toBe('Autonomy Lab')
    expect(project.name).toBe('Robotics Research')
  })

  it('rejects a blank project name', () => {
    const renameProject = domainRenameProject

    expect(() => renameProject(project, '   ')).toThrow(
      'Project name is required',
    )
  })
})
