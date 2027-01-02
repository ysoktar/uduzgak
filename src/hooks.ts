import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { ApiError } from './api'
import type { Changed } from './api'
import { onChange } from './live'

/**
 * Repeats while the page is visible, and right away when someone returns to it or the server says that something changed.
 * With "only" it leaves out the other changes.
 */
export function usePolling(load: () => Promise<void>, seconds: number, only?: Changed) {
  const latest = useEffectEvent(load)
  useEffect(() => {
    let timer = 0
    let stopped = false
    let running = false
    let again = false
    async function tick() {
      // An answer on its way may not have the change yet.
      if (running) {
        again = true
        return
      }
      clearTimeout(timer)
      running = true
      do {
        again = false
        if (!document.hidden) {await latest()}
      } while (again && !stopped)
      running = false
      if (!stopped) {timer = window.setTimeout(() => {void tick()}, seconds * 1000)}
    }
    function wake() {
      if (!document.hidden) {void tick()}
    }
    void tick()
    document.addEventListener('visibilitychange', wake)
    const ignore = onChange(changed => {if (!only || changed === only) {wake()}})
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      ignore()
    }
  }, [seconds, only])
}

/** Keeps a server answer fresh. A change made meanwhile wins over an answer that was already on its way. */
export function useLive<T>(load: () => Promise<T>, seconds: number, only?: Changed) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const version = useRef(0)
  const set = useCallback((value: T) => {
    version.current++
    setData(value)
    setError(undefined)
  }, [])
  async function reload() {
    const started = ++version.current
    try {
      const next = await load()
      if (started !== version.current) {return}
      setData(current => JSON.stringify(current) === JSON.stringify(next) ? current : next)
      setError(undefined)
    } catch (error_) {
      if (started === version.current) {setError(messageOf(error_))}
    }
  }
  usePolling(reload, seconds, only)
  return { data, error, set, reload }
}

export function messageOf(error: unknown) {
  if (error instanceof ApiError) {return error.message}
  reportError(error)
  return 'Something went wrong. Reload the page and try again.'
}

export function useStored(key: string) {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? '')
  return [value, (next: string) => {
    localStorage.setItem(key, next)
    setValue(next)
  }] as const
}
