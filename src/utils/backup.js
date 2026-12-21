import { objectId, parseInput } from './walrus.js'

// Portable identifiers and local labels only. Restored items have no trusted
// storage facts until the same Mainnet checks used for new entries complete.
export function backup(items) {
  return (
    JSON.stringify(
      {
        format: 'blobboard/watchlist',
        version: 1,
        network: 'mainnet',
        items: items.map(({ id, kind, label, domain }) => ({ id, kind, label, domain })),
      },
      null,
      2,
    ) + '\n'
  )
}

export function parseBackup(input) {
  let data
  try {
    data = JSON.parse(input)
  } catch {
    throw new Error('Choose a Blobboard JSON backup.')
  }
  if (
    data?.format !== 'blobboard/watchlist' ||
    data.version !== 1 ||
    data.network !== 'mainnet' ||
    !Array.isArray(data.items)
  )
    throw new Error('Choose a Blobboard Mainnet watchlist backup.')
  const entries = new Map()
  for (const item of data.items) {
    const id = objectId(item?.id)
    const domain = typeof item?.domain === 'string' ? item.domain.trim().toLowerCase() : null
    const label = item?.label ?? ''
    if (
      !id ||
      !['Blob', 'Site'].includes(item.kind) ||
      typeof label !== 'string' ||
      label.length > 64 ||
      (item.domain != null && (item.kind !== 'Site' || !domain || parseInput(domain)?.name !== domain))
    )
      throw new Error('The backup contains an invalid item. No changes made.')
    entries.set(id, { id, kind: item.kind, label: label.trim(), ...(domain ? { domain } : {}) })
  }
  return [...entries.values()]
}
