import { HttpError, readJson, requireStaff, route } from '@/lib/server/http'
import { leetCodeRows, queueLeetCode } from '@/lib/server/leetcode'

export const dynamic = 'force-dynamic'

/** Null means every class the person looks after. */
function parseClassId(value: unknown) {
  if (value === null || value === undefined) return null
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid section')
  return id
}

export const GET = route(async (request) =>
  leetCodeRows(await requireStaff(), parseClassId(new URL(request.url).searchParams.get('classId')))
)

export const POST = route(async (request) =>
  queueLeetCode(await requireStaff(), parseClassId((await readJson(request)).classId))
)
