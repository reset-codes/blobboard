import { SYSTEM, graphql } from './sui.js'
import { versionKey } from './network.js'
import { DAY } from './renewal.js'

// Stable checkpoint numbers let browsers reuse old samples. Checkpoint speed varies,
// so time axes, labels and comparisons always use the actual onchain timestamps.
export function samplePlan(head) {
  if (!Number.isSafeInteger(head) || head < 1) return []
  const checkpoints = new Set()
  for (const [step, count] of [
    [30000, 15],
    [90000, 34],
    [180000, 68],
    [360000, 103],
  ]) {
    const top = Math.floor(head / step) * step
    for (let i = 0; i < count && top - step * i > 0; i++) checkpoints.add(top - step * i)
  }
  return [...checkpoints].sort((a, b) => b - a)
}

export function asSample(network) {
  const src = network?.sources?.storage
  if (!src) return null
  const sameRates = src.checkpoint === network.sources.rates?.checkpoint
  return {
    checkpoint: src.checkpoint,
    time: src.time,
    used: network.used,
    capacity: network.capacity,
    epoch: network.storageEpoch ?? null,
    storagePrice: sameRates ? network.storagePrice : null,
    writePrice: sameRates ? network.writePrice : null,
  }
}

export function validSample(point) {
  return (
    Number.isSafeInteger(point?.checkpoint) &&
    point.checkpoint > 0 &&
    Number.isSafeInteger(point.time) &&
    point.time > 0 &&
    point.time < Date.now() + 60000 &&
    Number.isSafeInteger(point.capacity) &&
    point.capacity > 0 &&
    Number.isSafeInteger(point.used) &&
    point.used >= 0 &&
    point.used <= point.capacity
  )
}

export function joinSamples(...sources) {
  const map = new Map()
  for (const data of sources) {
    if (!Array.isArray(data)) continue
    for (const p of data) if (validSample(p)) map.set(p.checkpoint, p)
  }
  return [...map.values()].sort((a, b) => a.time - b.time)
}

const properties = {
  used: 'used_capacity_size',
  capacity: 'total_capacity_size',
  epoch: 'future_accounting.current_index',
  storagePrice: 'storage_price_per_unit_size',
  writePrice: 'write_price_per_unit_size',
}

// A named dynamic field can be queried historically. Listing all fields at an
// old checkpoint would require a live-object index outside its retention window.
export async function historyBatch(checkpoints, version, signal, retry = true) {
  if (!checkpoints.length) return []
  const selected = Object.entries(properties)
    .map(([key, path]) => key + ':extract(path:"' + path + '"){json}')
    .join(' ')
  const fields = checkpoints.map((cp, i) => {
    if (!Number.isSafeInteger(cp) || cp <= 0) throw new Error('Invalid checkpoint')
    return `time${i}:checkpoint(sequenceNumber:${cp}) {timestamp}
      at${i}:object(address:"${SYSTEM}",atCheckpoint:${cp}) {
        asMoveObject{contents{json}}
        dynamicField(name:{type:"u64",bcs:"${versionKey(version)}"}){
          value{...Measures}
        }
      }`
  })
  const data = await graphql(
    'query StorageHistory { ' +
      fields.join('\n') +
      ' } fragment Measures on MoveValue { ' +
      selected +
      ' }',
    {},
    signal,
    { partial: true, timeout: 14000 },
  )
  const samples = []
  const missing = new Map()
  checkpoints.forEach((cp, i) => {
    const state = data['at' + i]
    const actual = Number(state?.asMoveObject?.contents?.json?.version)
    if (actual !== version) {
      if (retry && Number.isSafeInteger(actual) && actual > 0)
        missing.set(actual, [...(missing.get(actual) || []), cp])
      return
    }
    const record = { checkpoint: cp, time: Date.parse(data['time' + i]?.timestamp) }
    const value = state?.dynamicField?.value
    for (const key in properties)
      record[key] = value?.[key]?.json == null ? null : Number(value[key].json)
    if (validSample(record)) samples.push(record)
  })
  for (const [other, ids] of missing) {
    try {
      samples.push(...(await historyBatch(ids, other, signal, false)))
    } catch (error) {
      if (signal?.aborted || !samples.length) throw error
    }
  }
  if (!samples.length) throw new Error('Checkpoint history unavailable')
  return samples
}

export async function fetchHistory(network, saved = [], { signal, onBatch } = {}) {
  const current = asSample(network)
  if (!current || !network.version) throw new Error('No recent system checkpoint')
  const plan = samplePlan(current.checkpoint)
  const existing = new Set(plan)
  let points = joinSamples(saved).filter((p) => existing.has(p.checkpoint))
  const have = new Set(points.map((p) => p.checkpoint))
  const missing = plan.filter((cp) => !have.has(cp))
  // Show a meaningful range early when a static build hasn't been refreshed for months.
  if (missing.length > 16) {
    const first = Array.from(
      { length: 8 },
      (_, i) => missing[Math.floor((i * (missing.length - 1)) / 7)],
    )
    missing.splice(0, missing.length, ...first, ...missing.filter((cp) => !first.includes(cp)))
  }
  for (let i = 0; i < missing.length; i += 8) {
    if (signal?.aborted) throw signal.reason
    const more = await historyBatch(missing.slice(i, i + 8), network.version, signal)
    points = joinSamples(points, more)
    onBatch?.(points)
  }
  return points
}

export function seriesFor(history, days, metric) {
  const rows = history
    .map((row) => ({
      ...row,
      value: metric === 'utilization' ? (100 * row.used) / row.capacity : row[metric],
    }))
    .filter((row) => Number.isFinite(row.value))
  const end = rows.at(-1)?.time
  return rows.filter((point) => point.time >= end - days * DAY)
}

// First/last readings are observed samples. Comparing consecutive ranges makes
// the net change across an epoch boundary visible without guessing its cause.
export function epochObservations(history) {
  const epochs = new Map()
  for (const point of joinSamples(history)) {
    if (!Number.isSafeInteger(point.epoch) || point.epoch < 1) continue
    if (!epochs.has(point.epoch)) epochs.set(point.epoch, { epoch: point.epoch, first: point, count: 0 })
    const bucket = epochs.get(point.epoch)
    bucket.last = point
    bucket.count++
  }
  return [...epochs.values()]
    .map(({ epoch, first, last, count }, i, rows) => {
      const prior = rows[i - 1]
      const comparable = prior?.epoch === epoch - 1 && first.time - prior.last.time <= 2 * DAY
      return {
        epoch,
        first,
        last,
        count,
        within: count > 1 ? last.used - first.used : null,
        boundary: comparable ? first.used - prior.last.used : null,
      }
    })
    .reverse()
}
