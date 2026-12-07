import { describe, expect, it } from 'vitest'

import { createProject, moveProjectToArea as domainMoveProjectToArea } from './project'

const project = createProject({
  id: 'project-1',
  name: 'Robotics Research',
  now: '2026-09-03T19:10:00.000Z',
})

describe('moveProjectToArea', () => {
  it('assigns a project to a trimmed area id without mutating the original', () => {
    const next = domainMoveProjectToArea(project, '  area-1  ')

    expect(next?.areaId).toBe('area-1')
    expect(project).not.toHaveProperty('areaId')
  })

  it('clears an area assignment with null', () => {
    const assigned = { ...project, areaId: 'area-1' }

    expect(domainMoveProjectToArea(assigned, null)).toEqual(project)
  })
})
