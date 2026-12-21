import { status, watchStatus, DAY } from './renewal.js'
import { exportCsv } from './export.js'

export function portfolioTotals(items, network, now) {
  const result = { active: 0, soon: 0, bytes: 0, encoded: 0 }
  for (const item of items) {
    const state = status(item, network, now)
    if (!['Certified', 'Renew soon'].includes(state.text)) continue
    result.active++
    if (state.text === 'Renew soon') result.soon++
    result.bytes += item.size
    result.encoded += item.stored
  }
  return result
}

// Group active registrations by renewal term and deletability. A shared term
// makes future batching worth investigating, but cannot guarantee a saving.
export function reviewSmallBlobs(items, network, now) {
  const groups = new Map()
  for (const item of items) {
    if (!matches(item, 'small', '', network, now)) continue
    const key = item.end + '-' + item.deletable
    if (!groups.has(key))
      groups.set(key, { end: item.end, deletable: item.deletable, files: 0, bytes: 0, encoded: 0 })
    const group = groups.get(key)
    group.files++
    group.bytes += item.size
    group.encoded += item.stored
  }
  return [...groups.values()].filter((row) => row.files > 1).sort((a, b) => b.encoded - a.encoded)
}

export function matches(item, filter, term, network, now) {
  const state = status(item, network, now)
  const nameDue =
    item.domainEnd > now && item.domainEnd <= now + 14 * DAY && !item.domainChanged && !item.nameError
  if (
    filter === 'small' &&
    (item.kind !== 'Blob' ||
      !(item.size < 10000000) ||
      !['Certified', 'Renew soon'].includes(state.text))
  )
    return false
  if (filter === 'active' && !['Certified', 'Covered', 'Renew soon'].includes(state.text)) return false
  if (filter === 'soon' && state.text !== 'Renew soon' && !nameDue) return false
  if (filter === 'expired' && state.text !== 'Expired' && !(item.domainEnd && item.domainEnd <= now))
    return false
  if (
    filter === 'unknown' &&
    !item.nameError &&
    !item.domainChanged &&
    !['Check failed', 'Unverified', 'Uncertified', 'Epoch unknown'].includes(state.text)
  )
    return false
  return [item.id, item.name, item.domain, item.label, item.blobId, item.kind].some((value) =>
    value?.toLowerCase().includes(term.trim().toLowerCase()),
  )
}

export function compare(a, b, network, now) {
  // Prioritize actionable terms, keep already-lapsed records out of their way.
  function group(item) {
    const { text } = status(item, network, now)
    if (text === 'Expired') return 3
    if (text === 'Renew soon') return 0
    if (['Certified', 'Covered'].includes(text)) return 1
    return 2
  }
  return group(a) - group(b) || (a.end ?? Infinity) - (b.end ?? Infinity) || a.id.localeCompare(b.id)
}

export function recordRows(items, board) {
  const rows = items.map((item) => {
    const state = status(item, board.network, board.now)
    const siteNotInspected =
      item.kind === 'Site' && !item.groups && !item.checked && !item.end && !item.error
    return [
      item.kind,
      item.id,
      item.label || item.domain || item.name,
      item.blobId,
      item.size,
      item.stored,
      siteNotInspected ? 'Not checked' : state.text,
      item.deletable,
      item.start,
      item.end,
      board.timing && state.expires ? new Date(state.expires).toISOString() : '',
      board.network.sources.timing.checkpoint,
      board.timing ? 'Current' : 'Saved',
      item.domain,
      item.domainEnd ? new Date(item.domainEnd).toISOString() : '',
      item.domain ? watchStatus(item, board.network, board.now).text : '',
      item.checked ? new Date(item.checked).toISOString() : '',
    ]
  })
  return [
    [
      'Type',
      'Object ID',
      'Label',
      'Content ID',
      'Original bytes',
      'Encoded bytes',
      'Term status',
      'Deletable',
      'Start epoch',
      'End epoch',
      'Estimated expiry UTC',
      'Epoch checkpoint',
      'Epoch data',
      'SuiNS name',
      'Name expiry UTC',
      'Site status',
      'Last successful check UTC',
    ],
    ...rows,
  ]
}

export function exportRecords(items, board, filename) {
  exportCsv(recordRows(items, board), filename)
}

export function summary(
  {
    id,
    kind,
    name,
    end,
    start,
    certified,
    size,
    stored,
    deletable,
    blobId,
    domain,
    domainEnd,
    domainChanged,
    nameError,
  },
  label,
  previous,
) {
  const nameRecord = domain
    ? { domain, domainEnd, domainChanged, nameError }
    : previous?.domain
      ? {
          domain: previous.domain,
          domainEnd: previous.domainEnd,
          domainChanged: previous.domainChanged,
          nameError: previous.nameError,
        }
      : {}
  return {
    id,
    kind,
    name,
    end,
    start,
    certified,
    size,
    stored,
    deletable,
    blobId,
    ...nameRecord,
    label: label ?? previous?.label,
    checked: Date.now(),
  }
}
