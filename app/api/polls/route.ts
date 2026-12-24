import { readJson, requireStaff, route } from '@/lib/server/http'
import { createPoll, staffPolls } from '@/lib/server/polls'

export const dynamic = 'force-dynamic'

export const GET = route(async (request) =>
  staffPolls(await requireStaff(), new URL(request.url).searchParams.get('cursor'))
)

export const POST = route(async (request) => createPoll(await requireStaff(), await readJson(request)))
