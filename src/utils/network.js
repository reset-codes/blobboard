import { SYSTEM, STAKING, WALRUS, graphql, objectId } from './sui.js'

const positive = (value) =>
  (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) > 0
    ? Number(value)
    : null
const amount = (value) => (value === '0' || value === 0 ? 0 : positive(value))
export const MAX_AGE = 10 * 60000

// The inner state is a Move dynamic field keyed by the parent's current u64 version.
export function versionKey(version) {
  const buffer = new ArrayBuffer(8)
  new DataView(buffer).setBigUint64(0, BigInt(version), true)
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
}

function inner(object) {
  const key = object?.asMoveObject?.contents?.json?.version
  const field = object?.dynamicFields?.nodes?.find((row) => String(row?.name?.json) === String(key))
  return field?.value?.json || object?.state?.value?.json
}

function schedule(system) {
  // The ring wraps at the horizon. Its physical index is not an epoch number.
  const rows = system?.future_accounting?.ring_buffer ?? []
  if (!Array.isArray(rows)) return []
  return rows
    .map((row) => ({ epoch: positive(row?.epoch), used: amount(row?.used_capacity) }))
    .filter((row) => row.epoch && row.used != null)
    .sort((a, b) => a.epoch - b.epoch)
}

export function networkStats(system, staking, checkpoint = {}, epochEvent) {
  const reservations = schedule(system)
  const epoch = positive(staking?.epoch) ?? reservations[0]?.epoch ?? null
  const state = staking?.epoch_state
  const eventTime =
    Number(epochEvent?.contents?.json?.epoch) === epoch && Date.parse(epochEvent.timestamp)
  const start = eventTime || (state?.['@variant'] === 'EpochChangeDone' ? positive(state.pos0) : null)
  const previous = new Map(
    (staking?.previous_committee?.pos0?.contents ?? []).map((row) => [row.key, row.value.length]),
  )
  const current =
    system?.committee?.members?.map((row) => [row.node_id, row.weight]) ??
    staking?.committee?.pos0?.contents?.map((row) => [row.key, row.value.length]) ??
    []
  const members = current
    .filter(([id, weight]) => objectId(id) && positive(weight))
    .map(([id, shards]) => ({
      id,
      shards: Number(shards),
      previous: previous.size ? (previous.get(id) ?? 0) : null,
    }))
    .sort((a, b) => b.shards - a.shards)
  const totalShards = members.reduce((sum, m) => sum + m.shards, 0)
  const shards = positive(staking?.n_shards) || totalShards || null
  const capacity = positive(system?.total_capacity_size)
  const used =
    amount(system?.used_capacity_size) ?? reservations.find((r) => r.epoch === epoch)?.used ?? null
  return {
    timestamp: Date.parse(checkpoint.timestamp) || null,
    checkpoint: positive(checkpoint.sequenceNumber),
    epoch,
    start,
    duration: positive(staking?.epoch_duration),
    members,
    nodes: members.length && totalShards === shards ? members.length : null,
    shards,
    capacity,
    used: capacity && used > capacity ? null : used,
    storagePrice: amount(system?.storage_price_per_unit_size),
    writePrice: amount(system?.write_price_per_unit_size),
    reservations:
      !system?.future_accounting?.length ||
      reservations.length === Number(system.future_accounting.length)
        ? reservations
        : [],
    storageEpoch: positive(system?.future_accounting?.current_index) ?? reservations[0]?.epoch ?? null,
  }
}

export const sections = {
  storage: ['capacity', 'used', 'version', 'storageEpoch'],
  reservations: ['reservations'],
  rates: ['storagePrice', 'writePrice'],
  committee: ['members', 'nodes', 'shards'],
  timing: ['epoch', 'start', 'duration'],
}

export function isComplete(data, section) {
  const count = (v) => Number.isSafeInteger(v) && v >= 0
  if (section === 'storage')
    return count(data?.capacity) && data.capacity > 0 && count(data.used) && data.used <= data.capacity
  if (section === 'rates') return count(data?.storagePrice) && count(data?.writePrice)
  if (section === 'reservations')
    return (
      Array.isArray(data?.reservations) &&
      data.reservations.length > 0 &&
      data.reservations.every(
        (r, i, rows) =>
          r?.epoch > 0 &&
          count(r.epoch) &&
          count(r.used) &&
          (i === 0 || r.epoch === rows[i - 1].epoch + 1),
      )
    )
  if (section === 'committee')
    return (
      data?.nodes > 0 &&
      data.shards > 0 &&
      Array.isArray(data.members) &&
      data.members.length === data.nodes &&
      data.members.every(
        (m) =>
          objectId(m?.id) &&
          count(m.shards) &&
          m.shards > 0 &&
          (m.previous == null || count(m.previous)),
      ) &&
      data.members.reduce((sum, m) => sum + m.shards, 0) === data.shards &&
      new Set(data.members.map((m) => m.id)).size === data.nodes
    )
  const time = data?.sources?.timing?.time ?? data?.timestamp
  return (
    section === 'timing' &&
    count(data?.epoch) &&
    data.epoch > 0 &&
    count(data.start) &&
    data.start > 0 &&
    count(data.duration) &&
    data.duration > 0 &&
    data.start <= time &&
    data.start + data.duration > time
  )
}

export function completeNetwork(data) {
  return Object.keys(sections).every((section) => data?.sources?.[section] && isComplete(data, section))
}

export function staleSections(network, receipts, now) {
  return Object.keys(sections).filter((key) => {
    const source = network.sources[key]
    const receipt = receipts?.[key]
    return (
      !receipt ||
      !source ||
      now - source.time >= MAX_AGE ||
      now + 60000 < source.time ||
      receipt.checkpoint !== source.checkpoint ||
      (key === 'timing' && now >= network.start + network.duration)
    )
  })
}

// Do not let a successful but partial response blank out a known-good section.
// Preserve each original checkpoint rather than relabeling saved data as live.
export function mergeNetwork(previous, incoming) {
  const result = { ...previous, sources: { ...previous?.sources } }
  if (!incoming?.timestamp || !incoming.checkpoint) return result
  for (const [key, fields] of Object.entries(sections)) {
    const source = incoming.sources
      ? incoming.sources[key]
      : { time: incoming.timestamp, checkpoint: incoming.checkpoint }
    if (
      !Number.isSafeInteger(source?.time) ||
      source.time <= 0 ||
      source.time > Date.now() + 60000 ||
      !Number.isSafeInteger(source.checkpoint) ||
      source.checkpoint <= 0 ||
      !isComplete(incoming, key) ||
      source.time < (result.sources[key]?.time ?? 0) ||
      source.checkpoint < (result.sources[key]?.checkpoint ?? 0)
    )
      continue
    for (const field of fields) result[field] = incoming[field]
    result.sources[key] = { time: source.time, checkpoint: source.checkpoint }
  }
  const newest = Object.values(result.sources).sort((a, b) => b.time - a.time)[0]
  return { ...result, timestamp: newest?.time, checkpoint: newest?.checkpoint }
}

const root = 'asMoveObject { contents { json } }'
const children =
  'dynamicFields(first:10) { nodes { name { json } value { ... on MoveValue { json } } } }'
function stateQuery(versions) {
  function fields(key) {
    const version = versions?.[key]
    return (
      root +
      ' ' +
      (version
        ? 'state:dynamicField(name:{type:"u64",bcs:"' +
          versionKey(version) +
          '"}) { value { ... on MoveValue { json } } }'
        : children)
    )
  }
  return `query WalrusState {
    checkpoint { sequenceNumber timestamp }
    system:object(address:"${SYSTEM}") { ${fields('system')} }
    staking:object(address:"${STAKING}") { ${fields('staking')} }
    events(last:1,filter:{type:"${WALRUS}::events::EpochChangeStart"}) {nodes{timestamp contents{json}}}
  }`
}

export async function fetchNetwork(signal) {
  let versions, best
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) throw signal.reason
    try {
      const data = await graphql(stateQuery(versions), {}, signal, {
        partial: true,
        timeout: attempt === 0 ? 6500 : 9000,
      })
      const network = networkStats(
        inner(data.system),
        inner(data.staking),
        data.checkpoint,
        data.events?.nodes?.[0],
      )
      versions = Object.fromEntries(
        ['system', 'staking'].map((key) => [
          key,
          positive(data[key]?.asMoveObject?.contents?.json?.version),
        ]),
      )
      network.version = versions.system
      if (!network.checkpoint || !network.timestamp || network.timestamp > Date.now() + 60000)
        throw new Error('Missing or invalid checkpoint')
      best = mergeNetwork(best, network)
      if (Object.keys(sections).every((section) => isComplete(network, section))) return best
    } catch (error) {
      if (signal?.aborted || (attempt && !best?.timestamp)) throw error
    }
  }
  if (!best?.timestamp) throw new Error('Walrus state missing')
  return best
}

export async function fetchOperators(members, signal) {
  const names = {}
  for (let i = 0; i < members.length; i += 40) {
    const ids = members
      .slice(i, i + 40)
      .map((m) => m.id)
      .filter(objectId)
    const data = await graphql(
      `query Operators {
      multiGetObjects(keys:[${ids.map((id) => '{address:"' + objectId(id) + '"}').join(',')}]) {
        address asMoveObject{ contents { name:extract(path:"node_info.name") { json } } }
      }
    }`,
      {},
      signal,
      { partial: true },
    )
    for (const node of data.multiGetObjects ?? []) {
      const name = node?.asMoveObject?.contents?.name?.json
      if (typeof name === 'string' && name.trim()) names[node.address] = name.trim().slice(0, 96)
    }
  }
  return names
}

export async function fetchActivity(signal) {
  const data = await graphql(
    `query Certifications {
    events(last:12,filter:{type:"${WALRUS}::events::BlobCertified"}) {
      nodes{timestamp contents{json} transaction{digest} sequenceNumber}
    }
  }`,
    {},
    signal,
  )
  return data.events.nodes
    .map(({ timestamp, contents, transaction, sequenceNumber }) => {
      const item = contents.json
      return {
        id: objectId(item.object_id),
        end: item.end_epoch,
        time: Date.parse(timestamp),
        extension: item.is_extension,
        digest: transaction.digest,
        sequence: sequenceNumber,
      }
    })
    .filter((event) => event.id && event.time)
    .reverse()
}
