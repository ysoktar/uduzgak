import { describe, expect, it } from 'vitest'

import { addTaskTrackedMinutes, createTask, deleteTaskTimeEntry, getTaskTrackedMinutes, startTaskTimer, stopTaskTimer } from './task'

function task() {
  return createTask({
    id: 'task-1',
    projectId: 'project-1',
    title: 'Track work',
    now: '2026-09-15T09:00:00.000Z',
  })
}

describe('Task time tracking', () => {
  it('adds and deletes immutable manual entries and totals tracked minutes', () => {

    const source = task()
    const withEntry = addTaskTrackedMinutes(source, {
      id: 'entry-1',
      minutes: 30,
      now: '2026-09-15T10:00:00.000Z',
    })

    expect(withEntry.timeEntries).toEqual([
      {
        id: 'entry-1',
        durationMs: 30 * 60_000,
        recordedAt: '2026-09-15T10:00:00.000Z',
      },
    ])
    expect(getTaskTrackedMinutes(withEntry)).toBe(30)
    expect(source).not.toHaveProperty('timeEntries')

    const withoutEntry = deleteTaskTimeEntry(withEntry, 'entry-1')
    expect(withoutEntry).not.toHaveProperty('timeEntries')
    expect(withEntry.timeEntries).toHaveLength(1)

    for (const minutes of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        addTaskTrackedMinutes(source, {
          id: 'entry-invalid',
          minutes,
          now: '2026-09-15T10:00:00.000Z',
        }),
      ).toThrow('Tracked minutes must be a positive integer')
    }

    expect(() =>
      addTaskTrackedMinutes(withEntry, {
        id: 'entry-1',
        minutes: 10,
        now: '2026-09-15T11:00:00.000Z',
      }),
    ).toThrow('Task time entry ID must be unique')
  })

  it('starts and stops one timer while keeping exact elapsed milliseconds', () => {

    const source = task()
    const started = startTaskTimer(source, '2026-09-15T10:00:00.000Z')
    expect(started.timerStartedAt).toBe('2026-09-15T10:00:00.000Z')
    expect(source).not.toHaveProperty('timerStartedAt')
    expect(() =>
      startTaskTimer(started, '2026-09-15T10:05:00.000Z'),
    ).toThrow('Task timer is already running')

    const stopped = stopTaskTimer(started, {
      id: 'entry-timer',
      stoppedAt: '2026-09-15T10:45:00.000Z',
    })
    expect(stopped).not.toHaveProperty('timerStartedAt')
    expect(stopped.timeEntries).toEqual([
      {
        id: 'entry-timer',
        durationMs: 45 * 60_000,
        recordedAt: '2026-09-15T10:45:00.000Z',
      },
    ])

    expect(() =>
      stopTaskTimer(source, {
        id: 'entry-missing',
        stoppedAt: '2026-09-15T10:45:00.000Z',
      }),
    ).toThrow('Task timer is not running')
    expect(() =>
      stopTaskTimer(started, {
        id: 'entry-zero',
        stoppedAt: '2026-09-15T10:00:00.000Z',
      }),
    ).toThrow('Task timer stop time must be after start time')
  })
})
