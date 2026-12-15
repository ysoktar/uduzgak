import { expect, it } from 'vitest'
import { executeWorkspaceCommand } from './guarded-workspace-commands'

it('distinguishes rejected commands from successful void and value results', () => {
  const events: Array<string | null> = []
  const report = (message: string | null) => events.push(message)
  expect(executeWorkspaceCommand(() => { throw new Error('Invalid task') }, report)).toEqual({ ok: false })
  expect(executeWorkspaceCommand(() => undefined, report)).toEqual({ ok: true, value: undefined })
  expect(executeWorkspaceCommand(() => 3, report)).toEqual({ ok: true, value: 3 })
  expect(events).toEqual(['Invalid task', null, null])
})

it('uses a stable fallback for an unexpected thrown value', () => {
  const events: Array<string | null> = []
  expect(executeWorkspaceCommand(() => { throw 'nope' }, message => events.push(message))).toEqual({ ok: false })
  expect(events).toEqual(['Workspace command failed'])
})
