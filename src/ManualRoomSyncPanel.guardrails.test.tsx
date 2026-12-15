/** @vitest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ManualRoomSyncPanel } from './ManualRoomSyncPanel'
import type { PreviewedTaskChange } from './sync/task-change-preview'

const change: PreviewedTaskChange = { taskId: 'task', field: 'title', before: 'Old', after: 'New' }

function fill(url = 'https://sync.example.org') {
  fireEvent.change(screen.getByLabelText('Server URL'), { target: { value: url } })
  fireEvent.change(screen.getByLabelText('Room ID'), { target: { value: 'a'.repeat(64) } })
  fireEvent.change(screen.getByLabelText('Room encryption key'), { target: { value: 'b'.repeat(64) } })
  fireEvent.change(screen.getByLabelText('Room access token'), { target: { value: 'token' } })
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Preview encrypted changes' }))
}

it('TDD 972: preview rejects non-loopback HTTP before a request', () => {
  const onPreview = vi.fn(async () => [])
  render(<ManualRoomSyncPanel onPreview={onPreview} />)
  fill('http://sync.example.org')
  submit()
  expect(onPreview).not.toHaveBeenCalled()
})

it('TDD 973: preview rejects embedded credentials before a request', () => {
  const onPreview = vi.fn(async () => [])
  render(<ManualRoomSyncPanel onPreview={onPreview} />)
  fill('https://user:secret@sync.example.org')
  submit()
  expect(onPreview).not.toHaveBeenCalled()
})

it('TDD 974: changing room clears completed preview data', async () => {
  render(<ManualRoomSyncPanel onPreview={async () => [change]} />)
  fill()
  submit()
  await screen.findByText(/Old → New/)
  fireEvent.change(screen.getByLabelText('Room ID'), { target: { value: 'c'.repeat(64) } })
  expect(screen.queryByText(/Old → New/)).toBeNull()
})

it('TDD 975: changing credentials suppresses stale in-flight results', async () => {
  let resolve!: (value: Array<PreviewedTaskChange>) => void
  render(<ManualRoomSyncPanel onPreview={() => new Promise(done => { resolve = done })} />)
  fill()
  submit()
  fireEvent.change(screen.getByLabelText('Room access token'), { target: { value: 'other' } })
  await act(async () => { resolve([change]) })
  expect(screen.queryByText(/Old → New/)).toBeNull()
})

it('TDD 976: stale failure is suppressed after changing server', async () => {
  let reject!: (reason: Error) => void
  render(<ManualRoomSyncPanel onPreview={() => new Promise((_resolve, fail) => { reject = fail })} />)
  fill()
  submit()
  fireEvent.change(screen.getByLabelText('Server URL'), { target: { value: 'https://other.example.org' } })
  await act(async () => { reject(new Error('private server detail')) })
  expect(screen.queryByRole('alert')).toBeNull()
})
