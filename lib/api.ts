import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('Network error. Please check your internet connection.')
  }
  const data = await response.json().catch(() => null)
  if (response.status === 401) window.location.replace(new URL('/login', window.location.origin).href)
  if (!response.ok) throw new ApiError(response.status, data?.error ?? 'Something went wrong. Please try again.')
  return data as T
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong')

export const LIVE_REFRESH_MS = 15_000
const MAX_REFRESH_MS = 5 * 60_000

/**
 * How long to wait before the next refresh. Doubles after every failure, so a struggling
 * server gets room to recover, and varies by 20% so that browsers do not all ask at once.
 */
export const refreshDelay = (intervalMs: number, failures: number, random = Math.random()) =>
  Math.min(intervalMs * 2 ** failures, Math.max(MAX_REFRESH_MS, intervalMs)) * (0.8 + random * 0.4)

/**
 * Runs `load` now and then repeatedly, never twice at the same time. Pauses while the tab is
 * hidden unless `whileHidden` is set. Returns a function that stops it.
 */
export function startPolling(load: () => Promise<unknown>, intervalMs: number, { whileHidden = false } = {}) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let running = false
  let stopped = false

  const run = async () => {
    if (running || stopped || (document.hidden && !whileHidden)) return
    clearTimeout(timer)
    running = true
    try {
      await load()
      failures = 0
    } catch {
      failures += 1 // `load` reports its own errors.
    }
    running = false
    if (!stopped) timer = setTimeout(run, refreshDelay(intervalMs, failures))
  }

  run()
  if (!whileHidden) document.addEventListener('visibilitychange', run)
  return () => {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', run)
  }
}

/**
 * Loads JSON from `path`. With `refreshMs`, keeps it up to date while the tab is visible.
 * Pass null as the path to load nothing.
 */
export function useApi<T>(path: string | null, refreshMs?: number) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({
    path: null,
    data: null,
    error: null,
  })
  const latest = useRef(0)

  const refresh = useCallback(async () => {
    if (!path) return
    const request = ++latest.current
    try {
      const data = await api<T>(path)
      // Ignore replies that a newer request has overtaken.
      if (request === latest.current) setState({ path, data, error: null })
    } catch (error) {
      if (request === latest.current) {
        setState((previous) => ({
          path,
          data: previous.path === path ? previous.data : null,
          error: errorMessage(error),
        }))
      }
      throw error
    }
  }, [path])

  useEffect(() => {
    if (refreshMs) return startPolling(refresh, refreshMs)
    refresh().catch(() => {}) // The error is kept in state.
  }, [refresh, refreshMs])

  // Never show one path's data under another.
  const current = state.path === path
  return { data: current ? state.data : null, error: current ? state.error : null, refresh }
}
