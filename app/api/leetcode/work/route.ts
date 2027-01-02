import { limit } from '@/lib/server/redis'
import { requireStaff, route } from '@/lib/server/http'
import { runLeetCodeBatch } from '@/lib/server/leetcode'

export const maxDuration = 60

/** An open LeetCode window calls this repeatedly, so fetching works without a scheduler. */
export const POST = route(async () => {
  await limit(await requireStaff(), 'worker')
  return runLeetCodeBatch(10) // Small, so the window shows progress often.
})
