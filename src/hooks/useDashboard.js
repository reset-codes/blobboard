import { useCallback, useEffect, useRef, useState } from 'react'
import snapshot from '../snapshot.json'
import { read, store } from '../utils/cache'
import { loadFeed, validFeed } from '../utils/feeds'
import {
  fetchNetwork,
  fetchOperators,
  fetchActivity,
  staleSections,
  mergeNetwork,
} from '../utils/network'
import { fetchHistory, joinSamples, asSample } from '../utils/history'
import { fetchUpdates, mergeUpdates } from '../utils/updates'

const API = import.meta.env.VITE_BLOBBOARD_API?.replace(/\/$/, '')
const MINUTE = 60000

function initialData() {
  const cached = read('dashboard.v2', {})
  const network = mergeNetwork(snapshot.network, cached.network)
  const operators = validFeed('operators', cached.operators)
    ? { ...snapshot.operators, ...cached.operators }
    : snapshot.operators
  const activity =
    validFeed('activity', cached.activity) && cached.activity[0].time > snapshot.activity[0].time
      ? cached.activity
      : snapshot.activity
  return {
    network,
    history: joinSamples(snapshot.history, cached.history),
    updates: mergeUpdates(snapshot.updates, cached.updates),
    operators,
    activity,
  }
}

export function useDashboard() {
  const [data, setData] = useState(initialData)
  const ref = useRef(data)
  const [now, setNow] = useState(Date.now)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [checked, setChecked] = useState({})
  const last = useRef({})
  const retry = useCallback(() => setRefresh((n) => n + 1), [])
  useEffect(() => {
    const tick = () => {
      const time = Date.now()
      setNow(time)
      if (!document.hidden && time - (last.current.network ?? 0) >= 5 * MINUTE) retry()
    }
    const timer = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('online', retry)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('online', retry)
    }
  }, [retry])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    function apply(changes) {
      if (signal.aborted) return
      const value = { ...ref.current, ...changes }
      ref.current = value
      setData(value)
      store('dashboard.v2', value)
    }
    async function load(name, fetcher, wait = 0) {
      if (wait && Date.now() - (last.current[name] ?? 0) < wait) return
      try {
        let value = await loadFeed(API, name, fetcher, signal)
        if (signal.aborted) return
        if (!validFeed(name, value)) throw new Error('Incomplete feed')
        if (name === 'updates') value = mergeUpdates(ref.current.updates, value)
        if (name === 'operators') value = { ...ref.current.operators, ...value }
        if (name === 'activity' && value[0].time < ref.current.activity[0].time)
          throw new Error('Older certifications')
        if (name === 'history') value = joinSamples(value)
        apply({ [name]: value })
        if (name !== 'updates' || !value.unavailable.length) last.current[name] = Date.now()
        setChecked((s) => ({ ...s, [name]: true }))
      } catch {
        if (!signal.aborted) setChecked((s) => ({ ...s, [name]: false }))
      }
    }
    async function loadAll() {
      setLoading(true)
      last.current.network = Date.now()
      load('updates', () => fetchUpdates(signal, ref.current.updates), 30 * MINUTE)
      load('activity', () => fetchActivity(signal))
      try {
        const current = await loadFeed(API, 'network', () => fetchNetwork(signal), signal)
        if (signal.aborted) return
        const network = mergeNetwork(ref.current.network, current)
        apply({ network })
        setChecked((s) => ({ ...s, network: current.sources }))
        if (current.sources.storage) {
          load('history', () =>
            fetchHistory(network, ref.current.history, {
              signal,
              onBatch: (history) => apply({ history: joinSamples(ref.current.history, history) }),
            }),
          )
        }
        if (current.sources.committee) {
          const missing = network.members.some((m) => !ref.current.operators[m.id])
          load('operators', () => fetchOperators(network.members, signal), missing ? 0 : 360 * MINUTE)
        }
      } catch {
        if (!signal.aborted) setChecked((s) => ({ ...s, network: {} }))
      } finally {
        if (!signal.aborted) {
          setLoading(false)
          setNow(Date.now())
        }
      }
    }
    const defer = setTimeout(loadAll, 0)
    return () => {
      clearTimeout(defer)
      controller.abort()
    }
  }, [refresh])

  const { network } = data
  const stale = staleSections(network, checked.network, now)
  const timing = !stale.includes('timing')
  const live = asSample(network)
  const history = joinSamples(data.history, live ? [live] : [])
  return { ...data, history, now, loading, stale, checked, timing, retry, refresh }
}
