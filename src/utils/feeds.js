import { request, objectId } from './sui.js'
import { completeNetwork, staleSections } from './network.js'
import { validSample } from './history.js'
import { validUpdate } from './updates.js'

export function validFeed(name, data) {
  switch (name) {
    case 'network':
      return completeNetwork(data) && staleSections(data, data.sources, Date.now()).length === 0
    case 'operators':
      return (
        !!data &&
        Object.keys(data).length > 0 &&
        Object.entries(data).every(
          ([id, v]) => objectId(id) && typeof v === 'string' && v.trim() && v.length <= 96,
        )
      )
    case 'updates':
      return (
        Array.isArray(data?.items) &&
        data.items.length > 0 &&
        data.items.every(validUpdate) &&
        Array.isArray(data.unavailable) &&
        !!data.checked
      )
    case 'history':
      return Array.isArray(data) && data.length > 0 && data.every(validSample)
    case 'activity':
      return (
        Array.isArray(data) &&
        data.length > 0 &&
        data.every(
          (row) =>
            objectId(row?.id) &&
            Number.isSafeInteger(row.end) &&
            Number.isSafeInteger(row.time) &&
            row.time > 0 &&
            row.time <= Date.now() + 60000 &&
            /^[A-Za-z0-9]+$/.test(row.digest),
        )
      )
    default:
      return false
  }
}

// Only the five public feeds may use the optional shared cache. Object, site,
// address, and SuiNS lookups never pass through it.
export async function loadFeed(base, name, fallback, signal) {
  if (base) {
    try {
      const data = await request(base + '/v1/' + name, { signal, timeout: 7500 })
      if (validFeed(name, data)) return data
    } catch {
      if (signal.aborted) throw signal.reason
    }
  }
  return fallback()
}
