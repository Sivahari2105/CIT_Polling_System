import 'server-only'
import { studentsIn } from './classes'
import { db, fetchAll, unwrap } from './db'
import { HttpError } from './http'
import type { StaffActor } from './people'
import type { LeetCodeResult, LeetCodeRow } from '@/types'

/** Results newer than this are reused instead of being fetched again. */
const FRESH_MS = 60 * 60 * 1000
const MAX_ATTEMPTS = 3
const RETRY_MS = 60_000
// LeetCode blocks clients that send requests too quickly.
const DELAY_MS = 500
const REQUEST_TIMEOUT_MS = 10_000
/** No new request starts after this, so that a batch ends well within `maxDuration`. */
const BATCH_TIME_MS = 40_000

const QUERY = `
  query studentStats($username: String!) {
    matchedUser(username: $username) {
      username
      profile { realName }
      contestBadge { name }
      problemsSolvedBeatsStats { difficulty percentage }
      submitStatsGlobal { acSubmissionNum { difficulty count } }
    }
    userContestRanking(username: $username) {
      attendedContestsCount
      rating
      globalRanking
      topPercentage
      badge { name }
    }
  }
`

async function leetCodeStats(username: string): Promise<LeetCodeResult> {
  const response = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Referer: 'https://leetcode.com',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    body: JSON.stringify({ query: QUERY, variables: { username } }),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => null)
  if (!response?.ok) throw new HttpError(502, `LeetCode did not respond properly (${response?.status ?? 'no reply'})`)

  // LeetCode reports an unknown user as an error alongside a null matchedUser.
  const { data } = await response.json()
  const user = data?.matchedUser
  if (!user) throw new HttpError(404, 'LeetCode user not found')

  const solved = (difficulty: string): number =>
    user.submitStatsGlobal?.acSubmissionNum?.find((item: any) => item.difficulty === difficulty)?.count ?? 0
  const beats = (difficulty: string): number =>
    user.problemsSolvedBeatsStats?.find((item: any) => item.difficulty === difficulty)?.percentage ?? 0
  const contest = data.userContestRanking

  return {
    username: user.username,
    realName: user.profile?.realName ?? '',
    totalSolved: solved('All'),
    easySolved: solved('Easy'),
    mediumSolved: solved('Medium'),
    hardSolved: solved('Hard'),
    easyPercentage: beats('Easy'),
    mediumPercentage: beats('Medium'),
    hardPercentage: beats('Hard'),
    rating: Math.round(contest?.rating ?? 0),
    globalRanking: contest?.globalRanking ?? 0,
    attendedContests: contest?.attendedContestsCount ?? 0,
    topPercentage: contest?.topPercentage ?? 0,
    badge: contest?.badge?.name ?? '',
    contestBadge: user.contestBadge?.name ?? '',
  }
}

type Profile = {
  username: string
  stats: LeetCodeResult | null
  error: string | null
  fetched_at: string | null
  queued_at: string | null
}

const usernameOf = (student: { leetcode_contest_id: string | null }) => student.leetcode_contest_id?.trim() ?? ''
const isUsername = (value: string) => /^[\w.-]{1,50}$/.test(value)

function studentsFor(actor: StaffActor, classId: number | null) {
  const classes = classId === null ? actor.classes : actor.classes.filter((item) => item.id === classId)
  if (classId !== null && classes.length === 0) throw new HttpError(403, 'You can only see your own sections')
  return studentsIn(classes)
}

/** What is known so far about each student of a class, or of all the person's classes. */
export async function leetCodeRows(actor: StaffActor, classId: number | null): Promise<LeetCodeRow[]> {
  const students = await studentsFor(actor, classId)
  const usernames = Array.from(new Set(students.map(usernameOf).filter(isUsername)))
  const profiles = usernames.length
    ? await fetchAll<Profile>((from, to) =>
        db().rpc('leetcode_for', { p_usernames: usernames }).order('username').range(from, to)
      )
    : []
  const byUsername = new Map(profiles.map((profile) => [profile.username, profile]))

  return students.map((student) => {
    const username = usernameOf(student)
    const profile = byUsername.get(username)
    const invalid = !username ? 'No LeetCode ID' : !isUsername(username) ? 'Invalid LeetCode username' : null
    return {
      reg_no: student.reg_no,
      stats: profile?.stats ?? null,
      error: invalid ?? profile?.error ?? null,
      queued: !!profile?.queued_at,
      fetched_at: profile?.fetched_at ?? null,
    }
  })
}

/** Queues everyone whose results are missing or old. `runLeetCodeBatch` does the fetching. */
export async function queueLeetCode(actor: StaffActor, classId: number | null): Promise<{ queued: number }> {
  const usernames = (await studentsFor(actor, classId)).map(usernameOf).filter(isUsername)
  if (usernames.length === 0) return { queued: 0 }
  const queued = unwrap(
    await db().rpc('queue_leetcode', {
      p_usernames: usernames,
      p_stale_before: new Date(Date.now() - FRESH_MS).toISOString(),
    })
  )
  return { queued }
}

async function saveProfile(username: string, values: Record<string, unknown>) {
  unwrap(await db().from('leetcode_profiles').update({ claimed_at: null, ...values }).eq('username', username))
}

/**
 * Fetches the next few queued profiles. Safe to call from several places at once: the
 * database gives work to one caller at a time and the others get nothing.
 */
export async function runLeetCodeBatch(limit: number): Promise<{ processed: number }> {
  const started = Date.now()
  const jobs = unwrap(await db().rpc('claim_leetcode', { p_limit: limit })) as { username: string; attempts: number }[]
  let processed = 0
  let blocked = false
  for (const { username, attempts } of jobs) {
    if (blocked || Date.now() - started > BATCH_TIME_MS) {
      // Not tried, so hand it back without using up an attempt.
      await saveProfile(username, { attempts: attempts - 1 })
      continue
    }
    if (processed > 0) await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
    processed += 1
    const done = () => ({ queued_at: null, attempts: 0, fetched_at: new Date().toISOString() })
    let stats: LeetCodeResult
    try {
      stats = await leetCodeStats(username)
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) {
        await saveProfile(username, { ...done(), stats: null, error: error.message })
        continue
      }
      // LeetCode is down or refusing us: stop here and let the rest wait for a later batch.
      blocked = true
      const message = error instanceof HttpError ? error.message : 'Could not read the reply from LeetCode'
      if (!(error instanceof HttpError)) console.error(`LeetCode fetch for ${username} failed:`, error)
      await saveProfile(username, {
        error: message,
        // Clearing fetched_at lets staff queue it again without waiting for it to become old.
        ...(attempts >= MAX_ATTEMPTS
          ? { queued_at: null, attempts: 0, fetched_at: null }
          : { queued_at: new Date(Date.now() + RETRY_MS).toISOString() }),
      })
      continue
    }
    await saveProfile(username, { ...done(), stats, error: null })
  }
  return { processed }
}
