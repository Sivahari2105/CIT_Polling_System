import { useCallback, useEffect, useRef, useState } from 'react'
import { LIVE_REFRESH_MS, api, errorMessage, startPolling } from './api'
import type { StaffPoll, StaffPollPage } from '@/types'

const fetchPage = (cursor?: string | null) =>
  api<StaffPollPage>(`/api/polls${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)

/** Adds the next, older page to the polls already loaded. */
export function appendPage(loaded: StaffPollPage, next: StaffPollPage): StaffPollPage {
  const known = new Set(loaded.polls.map((poll) => poll.id))
  return {
    polls: [...loaded.polls, ...next.polls.filter((poll) => !known.has(poll.id))],
    total: loaded.total,
    nextCursor: next.nextCursor,
  }
}

const isOlder = (a: StaffPoll, b: StaffPoll) => {
  const difference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  return difference < 0 || (difference === 0 && a.id < b.id)
}

/** Replaces the newest polls with a fresh first page and keeps the older ones already loaded. */
export function mergeFirstPage(loaded: StaffPollPage | null, first: StaffPollPage): StaffPollPage {
  if (!loaded || !first.nextCursor) return first // Nothing is older than this page.
  const fresh = new Set(first.polls.map((poll) => poll.id))
  // No overlap means there may be polls in between that were never loaded, so start over.
  if (!loaded.polls.some((poll) => fresh.has(poll.id))) return first
  const last = first.polls[first.polls.length - 1]
  const older = loaded.polls.filter((poll) => !fresh.has(poll.id) && isOlder(poll, last))
  return older.length ? { polls: [...first.polls, ...older], total: first.total, nextCursor: loaded.nextCursor } : first
}

/** The staff member's polls: the newest page stays live, and older pages load on request. */
export function useStaffPolls() {
  const [data, setData] = useState<StaffPollPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)
  const loadedCount = useRef(0)
  const reloading = useRef(0)

  useEffect(() => {
    loadedCount.current = data?.polls.length ?? 0
  }, [data])

  /** Ignores replies that a newer request has overtaken. */
  const load = useCallback(async (read: () => Promise<(loaded: StaffPollPage | null) => StaffPollPage>) => {
    const request = ++latest.current
    try {
      const update = await read()
      if (request !== latest.current) return
      setData(update)
      setError(null)
    } catch (error) {
      if (request === latest.current) setError(errorMessage(error))
      throw error
    }
  }, [])

  /** Reloads every page that is currently shown. */
  const refresh = useCallback(
    () => {
      reloading.current += 1
      return load(async () => {
        let page = await fetchPage()
        while (page.nextCursor && page.polls.length < loadedCount.current) {
          page = appendPage(page, await fetchPage(page.nextCursor))
        }
        return () => page
      }).finally(() => {
        reloading.current -= 1
      })
    },
    [load]
  )

  const nextCursor = data?.nextCursor
  const loadMore = useCallback(async () => {
    if (!nextCursor) return
    const next = await fetchPage(nextCursor)
    // Skip if the list was reloaded meanwhile and this page no longer follows on from it.
    setData((loaded) => (loaded?.nextCursor === nextCursor ? appendPage(loaded, next) : loaded))
  }, [nextCursor])

  useEffect(
    () =>
      startPolling(
        async () => {
          // A full reload covers more than this would, so do not overtake it.
          if (reloading.current > 0) return
          await load(async () => {
            const first = await fetchPage()
            return (loaded) => mergeFirstPage(loaded, first)
          })
        },
        LIVE_REFRESH_MS
      ),
    [load]
  )

  return { data, error, refresh, loadMore: nextCursor ? loadMore : null }
}
