import { parseId, readJson, requireStudent, route } from '@/lib/server/http'
import { respond } from '@/lib/server/polls'

export const PUT = route<{ params: Promise<{ id: string }> }>(async (request, { params }) =>
  respond(await requireStudent(), parseId((await params).id), await readJson(request))
)
