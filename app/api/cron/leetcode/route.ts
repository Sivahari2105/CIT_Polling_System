import { createHash, timingSafeEqual } from 'crypto'
import { HttpError, route } from '@/lib/server/http'
import { runLeetCodeBatch } from '@/lib/server/leetcode'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const hash = (value: string) => createHash('sha256').update(value).digest()

/** For a scheduler: keeps the queue moving when nobody has the LeetCode window open. */
export const GET = route(async (request) => {
  const secret = process.env.CRON_SECRET
  const given = request.headers.get('authorization') ?? ''
  if (!secret || !timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) throw new HttpError(401, 'Not allowed')
  return runLeetCodeBatch(40) // About as many as fit in one run.
})
