import { DAY, status, deadlines } from './renewal.js'
import { staleSections } from './network.js'
import { LookupError, inspect, resolveInput } from './walrus.js'

const iso = (time) => (time ? new Date(time).toISOString() : null)

// A report records the scope of a check. A site's owner need not hold every
// certified copy, so failing to find one cannot establish that a URL is down.
export function siteReport(item, network, now, { timing = true, days = 14 } = {}) {
  if (item.kind !== 'Site') throw new LookupError('Use a Walrus Site URL, name or object ID.')
  if (!Number.isInteger(days) || days < 1 || days > 3650)
    throw new LookupError('Use a warning window of 1 to 3650 days.')
  const state = status(item, network, now)
  const reliable = timing && !staleSections(network, network.sources, now).includes('timing')
  const known =
    !!item.end &&
    reliable &&
    !item.partial &&
    item.groups.length > 0 &&
    item.groups.every((g) => g.blob?.certified)
  const nameMissing = !!item.domain && !item.domainEnd
  const next = deadlines(item, network, now, reliable)[0]
  const due =
    (item.domainEnd && item.domainEnd <= now + days * DAY) ||
    state.text === 'Expired' ||
    (state.expires && state.expires <= now + days * DAY)
  const result = !known || nameMissing ? 'unverified' : due ? 'attention' : 'covered'
  return {
    schema: 1,
    network: 'mainnet',
    checkedAt: iso(now),
    result,
    warningDays: days,
    site: item.id,
    owner: item.owner ?? null,
    name: item.domain ?? null,
    nameExpiresAt: iso(item.domainEnd),
    clock: reliable
      ? {
          epoch: network.epoch,
          checkpoint: network.sources.timing.checkpoint,
          observedAt: iso(network.sources.timing.time),
        }
      : null,
    storageEndEpoch: known ? item.end : null,
    estimatedStorageExpiry: known ? iso(state.expires) : null,
    nextUpcoming: next ? { type: next.domain ? 'SuiNS' : 'Storage', time: iso(next.time) } : null,
    partial: !!item.partial,
    ownerDeletable: !!item.deletable,
    paths: item.groups.reduce((sum, g) => sum + g.paths.length, 0),
    matchedGroups: item.groups.filter((g) => g.blob?.certified).length,
    groups: item.groups.map((g) => ({
      blobId: g.blobId,
      object: g.blob?.id ?? null,
      quilt: g.quilt,
      paths: g.paths,
      endEpoch: g.blob?.end ?? null,
      deletable: g.blob?.deletable ?? null,
    })),
    scope:
      'Owner-held certified copies only. Storage dates are estimates. Portal availability is not tested.',
  }
}

export async function inspectSite(input, signal) {
  const resolved = await resolveInput(input, signal)
  if (resolved.isAddress || resolved.contentId)
    throw new LookupError('Use a Walrus Site URL, name or object ID.')
  const item = await inspect(resolved.id, signal)
  if (item.kind !== 'Site') throw new LookupError('Use a Walrus Site URL, name or object ID.')
  return { ...item, domain: resolved.name, domainEnd: resolved.domainEnd }
}

export function describeReport(report) {
  const lines = [
    'Blobboard · ' + (report.name ?? report.site) + ' · ' + report.result.toUpperCase(),
    report.paths +
      ' paths · ' +
      report.matchedGroups +
      '/' +
      report.groups.length +
      ' storage groups matched',
    report.storageEndEpoch
      ? 'Storage ends at epoch ' +
        report.storageEndEpoch +
        (report.estimatedStorageExpiry ? ' (estimated ' + report.estimatedStorageExpiry + ')' : '')
      : 'Storage coverage unverified',
    report.name
      ? 'Name expires ' + (report.nameExpiresAt ?? 'on an unknown date')
      : 'No SuiNS name supplied',
  ]
  if (report.nextUpcoming)
    lines.push('Next upcoming deadline · ' + report.nextUpcoming.type + ' · ' + report.nextUpcoming.time)
  if (report.ownerDeletable) lines.push('The owner can delete some resources early.')
  if (report.clock)
    lines.push('Epoch ' + report.clock.epoch + ' · Sui checkpoint ' + report.clock.checkpoint)
  return [...lines, report.scope].join('\n')
}
