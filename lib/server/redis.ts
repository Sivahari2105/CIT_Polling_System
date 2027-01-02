import 'server-only'
import { report } from '../monitor'
import { createHash, randomUUID } from 'node:crypto'
import { createClient } from 'redis'
import type { Actor } from './people'
import { HttpError } from './http'

const makeClient = (url: string) => createClient({
  url, disableOfflineQueue: true, commandOptions: { timeout: 500 },
  socket: { connectTimeout: 500, reconnectStrategy: false },
})

let connecting: Promise<ReturnType<typeof makeClient>> | undefined
let retryAt = 0
function unavailable() {
  if (Date.now() >= retryAt) report('redis')
  retryAt = Date.now() + 5000
}

async function withRedis<T>(run: (client: ReturnType<typeof makeClient>) => Promise<T>) {
  const url = process.env.REDIS_URL
  if (!url || Date.now() < retryAt) return
  try {
    if (!connecting) {
      const client = makeClient(url)
      client.on('error', () => { connecting = undefined; unavailable() })
      connecting = client.connect().then(() => client)
    }
    return await run(await connecting)
  } catch {
    connecting = undefined
    unavailable()
  }
}

const limits = { answer: 30, create: 10, leetcode: 6, worker: 60 }
// Increment and start the expiry together. No unbounded counter if a process exits.
const increment = `
  local n = redis.call('INCR', KEYS[1])
  if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
  if n > tonumber(ARGV[1]) then return redis.call('TTL', KEYS[1]) + 1 end
  return 0`

export async function limit(actor: Actor, action: keyof typeof limits) {
  const person = createHash('sha256').update(actor.role + ':' + actor.id).digest('hex')
  const seconds = await withRedis(client => client.eval(increment, {
    keys: ['pollflow:limit:' + action + ':' + person], arguments: [String(limits[action])],
  }))
  if (typeof seconds === 'number' && seconds > 0) {
    throw new HttpError(429, 'Too many requests. Please wait and try again.', seconds)
  }
}

const generation = (id: number) => 'pollflow:class:' + id
export async function invalidate(ids: number[]) {
  await Promise.all(ids.map(id => withRedis(client =>
    client.set(generation(id), randomUUID(), { EX: 60 })
  )))
}

// Each mutation switches the cache key. An older in-flight read can only fill the old key.
export async function classPolls<T>(id: number, load: () => Promise<T>) {
  const version = await withRedis(client => client.get(generation(id)))
  if (version === undefined) return load()
  const key = generation(id) + ':' + (version ?? 'initial')
  const cached = await withRedis(client => client.get(key))
  if (cached) {
    try { return JSON.parse(cached) as T } catch { /* Replace damaged entries. */ }
  }
  const rows = await load()
  await withRedis(client => client.set(key, JSON.stringify(rows), { EX: 5 }))
  return rows
}
