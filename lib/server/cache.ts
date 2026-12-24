import 'server-only'

/**
 * Remembers what `load` returned for each key for `ttlMs`. Requests that arrive together
 * share one load. The cache belongs to one server process, so keep the time short and
 * never use it for deciding who someone is. Do not modify the returned value.
 */
export function cached<K, T>(ttlMs: number, load: (key: K) => Promise<T>) {
  const entries = new Map<K, { value: Promise<T>; expires: number }>()
  return (key: K): Promise<T> => {
    const hit = entries.get(key)
    if (hit && hit.expires > Date.now()) return hit.value
    const entry = { value: load(key), expires: Date.now() + ttlMs }
    entries.set(key, entry)
    // Never remember a failure.
    entry.value.catch(() => {
      if (entries.get(key) === entry) entries.delete(key)
    })
    return entry.value
  }
}
