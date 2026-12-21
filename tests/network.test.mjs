import test from 'node:test'
import assert from 'node:assert/strict'
import snapshot from '../src/snapshot.json' with { type: 'json' }
import {
  epochObservations,
  asSample,
  fetchHistory,
  historyBatch,
  joinSamples,
  samplePlan,
  seriesFor,
} from '../src/utils/history.js'
import {
  fetchNetwork,
  networkStats,
  mergeNetwork,
  staleSections,
  completeNetwork,
  MAX_AGE,
  versionKey,
} from '../src/utils/network.js'
import { request } from '../src/utils/sui.js'
import { DAY } from '../src/utils/renewal.js'
import { loadFeed, validFeed } from '../src/utils/feeds.js'

const previous = snapshot.network
const time = previous.timestamp
const cp = previous.checkpoint
const receipt = { time: time + 100, checkpoint: cp + 1 }

test('release data contains complete, internally consistent mainnet readings', () => {
  assert.ok(completeNetwork(previous))
  assert.equal(previous.reservations[0].used, previous.used)
  assert.equal(previous.reservations[0].epoch, previous.epoch)
  assert.equal(previous.members.length, Object.keys(snapshot.operators).length)
  assert.ok(snapshot.history.length >= 90)
  assert.equal(snapshot.history.length, joinSamples(snapshot.history).length)
  assert.equal(snapshot.history.at(-1).time <= time, true)
  for (const name of ['history', 'operators', 'updates', 'activity'])
    assert.ok(validFeed(name, snapshot[name]), name)
})

test('missing sections and malformed readings keep the original checkpoint, including real zero', () => {
  const input = {
    ...previous,
    checkpoint: cp + 1,
    timestamp: time + 100,
    sources: undefined,
    used: null,
    writePrice: null,
    reservations: [],
    members: [],
  }
  const partial = mergeNetwork(previous, input)
  assert.equal(partial.used, previous.used)
  assert.equal(partial.writePrice, previous.writePrice)
  assert.deepEqual(partial.reservations, previous.reservations)
  assert.deepEqual(partial.members, previous.members)
  assert.equal(partial.sources.storage.checkpoint, cp)
  assert.deepEqual(partial.sources.timing, receipt)
  const zero = mergeNetwork(previous, { ...input, used: 0 })
  assert.equal(zero.used, 0)
  assert.equal(asSample(zero).storagePrice, null)
  assert.equal(zero.sources.storage.checkpoint, cp + 1)
  for (const bad of [-1, NaN, previous.capacity + 1, '', Infinity])
    assert.equal(mergeNetwork(previous, { ...input, used: bad }).used, previous.used)
  assert.equal(mergeNetwork(zero, previous).used, 0)
})

test('independent receipts expire and cannot mask a stale epoch or a failed refresh', () => {
  assert.deepEqual(staleSections(previous, previous.sources, time), [])
  assert.deepEqual(staleSections(previous, { ...previous.sources, storage: null }, time), ['storage'])
  assert.equal(staleSections(previous, previous.sources, time + MAX_AGE).length, 5)
  const atBoundary = { ...previous, start: time - previous.duration }
  assert.deepEqual(staleSections(atBoundary, previous.sources, time), ['timing'])
  assert.equal(staleSections(previous, undefined, time).length, 5)
})

test('the future accounting ring is ordered and supplies a current usage fallback', () => {
  const data = networkStats(
    {
      total_capacity_size: '1000',
      future_accounting: {
        length: 3,
        current_index: 49,
        ring_buffer: [
          { epoch: 51, used_capacity: 0 },
          { epoch: 49, used_capacity: '352' },
          { epoch: 50, used_capacity: '303' },
        ],
      },
    },
    null,
  )
  assert.equal(data.epoch, 49)
  assert.equal(data.used, 352)
  assert.deepEqual(
    data.reservations.map((r) => r.used),
    [352, 303, 0],
  )
  assert.equal(networkStats({ total_capacity_size: '100', used_capacity_size: '101' }, null).used, null)
})

test('retries the named versioned state and retains good sections from either response', async (t) => {
  let calls = 0
  const inner = (value) => ({
    asMoveObject: { contents: { json: { version: '4' } } },
    ...(calls === 1
      ? { dynamicFields: { nodes: [{ name: { json: '4' }, value: { json: value } }] } }
      : { state: { value: { json: value } } }),
  })
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    calls++
    const { query } = JSON.parse(body)
    if (calls === 2) assert.ok(query.includes(versionKey(4)))
    const system = {
      total_capacity_size: '2000',
      used_capacity_size: calls === 1 ? '1400' : null,
      write_price_per_unit_size: '4',
      storage_price_per_unit_size: '2',
    }
    const staking = {
      epoch: 50,
      epoch_duration: 14 * DAY,
      epoch_state: { '@variant': 'EpochChangeDone', pos0: time - 3 * DAY },
    }
    return Response.json({
      data: {
        system: inner(system),
        staking: calls === 2 ? inner(staking) : null,
        checkpoint: { sequenceNumber: cp + calls, timestamp: new Date(time + calls).toISOString() },
      },
      errors: [{ message: 'partial' }],
    })
  })
  const data = await fetchNetwork()
  assert.equal(calls, 2)
  assert.equal(data.used, 1400)
  assert.equal(data.epoch, 50)
  assert.equal(data.sources.storage.checkpoint, cp + 1)
  assert.equal(data.sources.timing.checkpoint, cp + 2)
  assert.equal(data.sources.committee, undefined)
})

test('history preserves version changes, uses real timestamps and excludes broken data', async (t) => {
  const fields = { used: { json: '10' }, capacity: { json: '40' }, epoch: { json: 40 } }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    calls++
    const query = JSON.parse(body).query
    assert.ok(query.includes(versionKey(calls === 1 ? 4 : 3)))
    const point = (version) => ({
      asMoveObject: { contents: { json: { version: String(version) } } },
      dynamicField: { value: fields },
    })
    return Response.json({
      data:
        calls === 1
          ? { at0: point(4), time0: { timestamp: new Date(time).toISOString() }, at1: point(3) }
          : { at0: point(3), time0: { timestamp: new Date(time - 2 * DAY).toISOString() } },
    })
  })
  const history = await historyBatch([cp, cp - 1], 4)
  assert.equal(calls, 2)
  const rows = joinSamples(history, history, [
    { ...history[0], used: 100 },
    { ...history[1], time: 'bad' },
    null,
  ])
  assert.equal(rows.length, 2)
  assert.equal(rows[0].checkpoint, cp - 1)
  assert.deepEqual(
    seriesFor(rows, 1, 'utilization').map((row) => row.value),
    [25],
  )
  assert.equal(seriesFor(rows, 7, 'writePrice').length, 0)
})

test('a new history plan reuses matching checkpoints without issuing requests', async (t) => {
  const data = samplePlan(cp).map((checkpoint) => ({
    ...asSample(previous),
    checkpoint,
    time: time - (cp - checkpoint),
  }))
  const mock = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('Unexpected request')
  })
  assert.equal((await fetchHistory(previous, data)).length, data.length)
  assert.equal(mock.mock.callCount(), 0)
  assert.deepEqual(samplePlan(-5), [])
})

test('optional cache timeout and invalid payload both fall back to the direct source', async (t) => {
  const signal = new AbortController().signal
  let n = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (n++ === 0) throw new Error('timeout')
    return Response.json({ sources: {}, used: null })
  })
  for (let i = 0; i < 2; i++)
    assert.equal(await loadFeed('https://example.org', 'network', () => previous, signal), previous)
  assert.equal(n, 2)
})

test('request timeout aborts a hung response without requiring AbortSignal.any', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  await assert.rejects(request('https://example.org', { timeout: 10 }), { name: 'AbortError' })
})

test('epoch observations separate sampled boundary changes from within-epoch changes', () => {
  const make = (i, epoch, used) => ({
    checkpoint: cp + i,
    epoch,
    time: time + (i - 75) * 3600000,
    capacity: 2000,
    used,
  })
  const rows = epochObservations([
    make(0, 40, 150),
    make(1, 40, 160),
    make(2, 41, 120),
    make(3, 41, 130),
    make(75, 42, 100),
  ])
  assert.equal(rows[0].boundary, null)
  assert.equal(rows[0].within, null)
  assert.equal(rows[1].boundary, -40)
  assert.equal(rows[1].within, 10)
  assert.equal(rows[2].count, 2)
})
