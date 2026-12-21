import snapshot from '../src/snapshot.json' with { type: 'json' }
import { fetchNetwork, fetchActivity, fetchOperators } from '../src/utils/network.js'
import { fetchUpdates } from '../src/utils/updates.js'
import { fetchHistory } from '../src/utils/history.js'
import { validFeed } from '../src/utils/feeds.js'

// TTLs in seconds. We only handle this fixed set of public aggregate feeds.
// Never forward a URL, query, cookie or header provided by a visitor.
const lifetime = { network: 120, activity: 60, operators: 3600, history: 900, updates: 1800 }
const headers = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' }

function error(status, message) {
  return Response.json(
    { error: message },
    {
      status,
      headers: { ...headers, 'Cache-Control': 'no-store', ...(status === 405 ? { Allow: 'GET' } : {}) },
    },
  )
}

export function createGateway({ loaders = {}, clock = Date.now, coalesce = false } = {}) {
  const memory = new Map()
  const pending = new Map()
  let points = snapshot.history
  function sources(signal) {
    return {
      network: () => fetchNetwork(signal),
      activity: () => fetchActivity(signal),
      operators: async () => fetchOperators((await read('network', signal)).members, signal),
      history: async () => {
        points = await fetchHistory(await read('network', signal), points, { signal })
        return points
      },
      updates: () => fetchUpdates(signal),
      ...loaders,
    }
  }

  async function read(name, signal) {
    const entry = memory.get(name)
    if (entry?.until > clock()) return entry.data
    // Node can share an in-flight request. Workers isolate I/O by request.
    if (coalesce && pending.has(name)) return pending.get(name)
    const load = async () => {
      const data = await sources(signal)[name]()
      if (!validFeed(name, data) || (name === 'updates' && data.unavailable.length))
        throw new Error('Incomplete public data')
      memory.set(name, { data, until: clock() + lifetime[name] * 1000 })
      return data
    }
    const promise = load()
    if (coalesce) pending.set(name, promise)
    try {
      return await promise
    } finally {
      pending.delete(name)
    }
  }

  return {
    async fetch(request, env, context) {
      const url = new URL(request.url)
      if (request.method !== 'GET') return error(405, 'Use GET')
      const name = url.pathname.match(/^\/v1\/([a-z]+)$/)?.[1]
      if (url.search || !Object.hasOwn(lifetime, name)) return error(404, 'Unknown feed')
      const cache = globalThis.caches?.default
      if (cache) {
        const cached = await cache.match(url.href).catch(() => null)
        if (cached) return cached
      }
      try {
        const data = await read(name, AbortSignal.timeout(20000))
        const ttl = Math.max(1, Math.floor((memory.get(name).until - clock()) / 1000))
        const response = Response.json(data, {
          headers: { ...headers, 'Cache-Control': 'public, max-age=' + ttl },
        })
        if (cache) context?.waitUntil(cache.put(url.href, response.clone()).catch(() => {}))
        return response
      } catch {
        // The browser retries the direct public source, then uses its dated fallback.
        return error(503, 'Public feed unavailable')
      }
    },
  }
}

export default createGateway()
