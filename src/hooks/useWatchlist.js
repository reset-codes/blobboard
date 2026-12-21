import { useEffect, useRef, useState } from 'react'
import { read, store } from '../utils/cache'
import { inspect, objectId, refreshBlobs, resolveInput } from '../utils/walrus'
import { summary } from '../utils/portfolio'

const KEY = 'watch.v1'
function saved() {
  const entries = read(KEY, [])
  return Array.isArray(entries)
    ? entries.filter((entry) => objectId(entry?.id) && ['Blob', 'Site'].includes(entry.kind))
    : []
}

export function useWatchlist(refresh) {
  const [items, setItems] = useState(saved)
  const [persisted, setPersisted] = useState(true)
  const list = useRef(items)
  const [checking, setChecking] = useState(items.length > 0)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    list.current = items
    setPersisted(store(KEY, items))
  }, [items])
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'blobboard.' + KEY && e.newValue !== JSON.stringify(list.current)) setItems(saved())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const started = Date.now()
    function apply(ids, results) {
      if (signal.aborted) return
      const found = new Map(results.map((row) => [row.id, row]))
      setItems((current) =>
        current.map((entry) => {
          if (!ids.includes(entry.id) || entry.checked > started) return entry
          return found.has(entry.id)
            ? summary(found.get(entry.id), entry.label)
            : { ...entry, error: true }
        }),
      )
    }
    async function refreshAll() {
      setChecking(true)
      const initial = list.current
      const blobs = initial.filter((i) => i.kind === 'Blob').map((i) => i.id)
      for (let i = 0; i < blobs.length && !signal.aborted; i += 40) {
        const ids = blobs.slice(i, i + 40)
        apply(ids, await refreshBlobs(ids, signal).catch(() => []))
      }
      const sites = initial.filter((i) => i.kind === 'Site')
      const owners = new Map()
      async function checkNext() {
        while (sites.length && !signal.aborted) {
          const site = sites.shift()
          try {
            const [item, record] = await Promise.all([
              inspect(site.id, signal, { owners }),
              site.domain ? resolveInput(site.domain, signal).catch(() => null) : null,
            ])
            apply(
              [site.id],
              [
                {
                  ...item,
                  domain: site.domain,
                  domainEnd: record?.domainEnd ?? site.domainEnd,
                  nameError: !!site.domain && !record,
                  domainChanged: !!record && record.id !== site.id,
                },
              ],
            )
          } catch {
            apply([site.id], [])
          }
        }
      }
      await Promise.all([checkNext(), checkNext()])
      if (!signal.aborted) setChecking(false)
    }
    const timer = setTimeout(refreshAll, 0)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [refresh, revision])

  function upsert(records) {
    const byId = new Map(records.map((item) => [item.id, item]))
    setItems((current) => [
      ...current.filter((item) => !byId.has(item.id)),
      ...[...byId.values()].map((item) =>
        summary(
          item,
          item.label,
          current.find((previous) => previous.id === item.id),
        ),
      ),
    ])
  }
  function remove(id) {
    setItems((current) => current.filter((entry) => entry.id !== id))
  }
  function restore(entries) {
    setChecking(true)
    setItems((current) => {
      const known = new Set(current.map((item) => item.id))
      return [...current, ...entries.filter((item) => !known.has(item.id))]
    })
    setRevision((r) => r + 1)
  }
  return { items, persisted, checking, upsert, remove, restore }
}
