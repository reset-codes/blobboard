import { BLOB, SITE, graphql, objectId, request } from './sui.js'
export { objectId } from './sui.js'
export const EXAMPLES = {
  Blob: '0xffffeef2a1b4107757655273b4b521bb6f45a41d7825ecdd1e6e7c2629a5fda9',
  Site: 'blobboard.wal.app',
}
export class LookupError extends Error {}

export const AGGREGATOR = 'https://aggregator.walrus-mainnet.walrus.space/v1/blobs/'

export function contentId(input) {
  const text = input.trim()
  const value = text.startsWith(AGGREGATOR) ? text.slice(AGGREGATOR.length) : text
  // Canonical unpadded base64url for 32 bytes. The final two bits are padding.
  return /^[a-zA-Z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value) ? value : null
}

export async function checkContent(input, signal) {
  const id = contentId(input)
  if (!id) throw new LookupError('Invalid Walrus content ID.')
  const { status, headers } = await request(AGGREGATOR + id, {
    signal,
    format: 'headers',
    method: 'HEAD',
    redirect: 'error',
    cache: 'no-store',
  })
  const length = headers.get('content-length')
  const success = status === 200
  return {
    kind: 'Content',
    blobId: id,
    httpStatus: status,
    success,
    checked: Date.now(),
    size:
      success && length !== null && Number.isSafeInteger(Number(length)) && Number(length) >= 0
        ? Number(length)
        : null,
  }
}

export function parseInput(input) {
  const content = contentId(input)
  if (content) return { contentId: content }
  const text = input.trim().toLowerCase()
  const id = objectId(text)
  if (id) return { id }
  const host = text.match(/^(?:https?:\/\/)?([a-z0-9.-]+)\.wal\.app(?:[/?#].*)?$/)?.[1]
  const suins =
    host ?? (text.startsWith('@') ? text.slice(1) : text.endsWith('.sui') ? text.slice(0, -4) : null)
  if (
    !suins ||
    suins.length > 200 ||
    !suins.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  )
    return null
  return { name: suins + '.sui', siteOnly: !!host }
}

export async function resolveInput(input, signal) {
  const parsed = parseInput(input)
  if (!parsed)
    throw new LookupError(
      'Use a full Sui object ID or address, a Walrus blob ID, a .sui name or a wal.app URL.',
    )
  if (parsed.id || parsed.contentId) return parsed
  const { nameRecord } = await graphql(
    `query Name {nameRecord(name:"${parsed.name}"){contents{json}}}`,
    {},
    signal,
  )
  const record = nameRecord?.contents?.json
  const raw = Number(record?.expiration_timestamp_ms)
  const expires = Number.isSafeInteger(raw) && raw > 0 && raw <= 8640000000000000 ? raw : null
  if (expires && expires <= Date.now()) throw new LookupError('This SuiNS name has expired.')
  const site = objectId(record?.data?.contents?.find((field) => field.key === 'walrus_site_id')?.value)
  const address = objectId(record?.target_address)
  if (!site && (parsed.siteOnly || !address))
    throw new LookupError('No matching Walrus Site or target address on this name.')
  return { id: site || address, name: parsed.name, domainEnd: expires || null, isAddress: !site }
}

export function blobId(value) {
  let number = BigInt(value)
  const bytes = Array.from({ length: 32 }, () => {
    const byte = Number(number & 255n)
    number >>= 8n
    return byte
  })
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace('=', '')
}

export function blobRecord(blob) {
  return {
    id: blob.id,
    kind: 'Blob',
    blobId: blobId(blob.blob_id),
    size: Number(blob.size),
    stored: Number(blob.storage.storage_size),
    certified: blob.certified_epoch != null,
    deletable: blob.deletable,
    start: blob.storage.start_epoch,
    end: blob.storage.end_epoch,
  }
}

const resourceQuery = `query Resources($id: SuiAddress!, $cursor: String) {
  object(address:$id) {
    owner { ... on AddressOwner { address { address } } }
    dynamicFields(first:50, after:$cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { name { json } value { ...on MoveValue { json } } }
    }
  }
}`

const ownerQuery = `query Blobs($id: SuiAddress!, $cursor: String) {
    objects(first:50, after:$cursor, filter:{owner:$id,type:"${BLOB}"}) {
      pageInfo { hasNextPage endCursor }
      nodes { asMoveObject { contents { json } } }
    }
}`

// Bound work on public RPCs. Unresolved matches must remain visible to the user.
async function pages(query, id, select, signal) {
  const rows = []
  let cursor
  for (let i = 0; i < 10; i++) {
    const page = select(await graphql(query, { id, cursor }, signal))
    rows.push(...page.nodes)
    if (!page.pageInfo.hasNextPage) return { rows, partial: false }
    cursor = page.pageInfo.endCursor
  }
  return { rows, partial: true }
}

// A group of directly owned Sites can share a single read of their owner's
// storage certificates. Recheck the owner on each resources page.
export async function checkSites(sites, owner, signal, receive) {
  if (
    !objectId(owner) ||
    sites.length > 10 ||
    !sites.every((site) => objectId(site.id) && site.kind === 'Site')
  )
    throw new LookupError('Choose up to ten directly owned sites.')
  const owned = await pages(ownerQuery, owner, (data) => data.objects, signal)
  const queue = [...sites]
  async function next() {
    while (queue.length && !signal.aborted) {
      const site = queue.shift()
      try {
        const resources = await pages(
          resourceQuery,
          site.id,
          (data) => {
            if (data.object?.owner?.address?.address !== owner)
              throw new LookupError('Owner changed. Rescan the address.')
            return data.object.dynamicFields
          },
          signal,
        )
        if (!signal.aborted)
          receive({ ...siteRecord(site, resources, owned), owner, checked: Date.now() })
      } catch {
        if (!signal.aborted) receive({ ...site, error: true })
      }
    }
  }
  await Promise.all([next(), next()])
}

export function siteRecord(site, resources, owned) {
  const matches = new Map()
  for (const node of owned.rows) {
    const blob = node.asMoveObject.contents.json
    if (
      blob.certified_epoch == null ||
      blob.blob_id == null ||
      !Number.isSafeInteger(blob.storage?.end_epoch)
    )
      continue
    const previous = matches.get(blob.blob_id)
    if (!previous || previous.end < blob.storage.end_epoch) matches.set(blob.blob_id, blobRecord(blob))
  }
  const groups = new Map()
  for (const row of resources.rows) {
    const item = row.value?.json
    if (!row.name?.json?.path) continue
    const key = item?.blob_id
    if (!groups.has(key))
      groups.set(key, {
        blobId: key != null ? blobId(key) : null,
        paths: [],
        blob: matches.get(key),
        quilt: !!item?.headers?.contents?.some(
          (h) => h.key.toLowerCase() === 'x-wal-quilt-patch-internal-id',
        ),
      })
    groups.get(key).paths.push(row.name.json.path)
  }
  const data = [...groups.values()].sort((a, b) => (a.blob?.end ?? Infinity) - (b.blob?.end ?? Infinity))
  const complete = data.length > 0 && !resources.partial && !owned.partial && data.every((g) => g.blob)
  return {
    id: site.id,
    name: site.name,
    kind: 'Site',
    groups: data,
    partial: resources.partial || owned.partial,
    end: complete ? data[0].blob.end : null,
    deletable: data.some((g) => g.blob?.deletable),
  }
}

export async function inspect(id, signal, { tryAddress = false, owners = new Map() } = {}) {
  const { object } = await graphql(
    `
      query Lookup($id: SuiAddress!) {
        object(address: $id) {
          owner {
            ... on AddressOwner {
              address {
                address
              }
            }
          }
          asMoveObject {
            contents {
              type {
                repr
              }
              json
            }
          }
        }
      }
    `,
    { id },
    signal,
  )
  if (!object && tryAddress) return { id, kind: 'Address' }
  if (!object)
    throw new LookupError('Object not found on Mainnet. Check the ID or whether it has been deleted.')
  const value = object.asMoveObject?.contents
  if (value?.type.repr === BLOB)
    return { ...blobRecord(value.json), owner: object.owner?.address?.address }
  if (value?.type.repr !== SITE)
    throw new LookupError('This Sui object is neither a Walrus Blob nor a Walrus Site.')
  const owner = object.owner?.address?.address
  if (owner && !owners.has(owner)) {
    owners.set(
      owner,
      pages(ownerQuery, owner, (data) => data.objects, signal).catch((error) => {
        if (signal?.aborted) throw error
        return { rows: [], partial: true }
      }),
    )
  }
  const [resources, owned] = await Promise.all([
    pages(
      resourceQuery,
      id,
      (data) => {
        if (data.object?.owner?.address?.address !== owner)
          throw new LookupError('Owner changed while checking storage. Retry the lookup.')
        return data.object.dynamicFields
      },
      signal,
    ),
    owners.get(owner) ?? { rows: [], partial: true },
  ])
  return { ...siteRecord(value.json, resources, owned), owner }
}

// User-controlled pagination avoids fetching thousands of objects up front.
export async function accountPage(id, kind, cursor, signal) {
  const query =
    kind === 'Site' ? ownerQuery.replace(BLOB, SITE).replace('query Blobs', 'query Sites') : ownerQuery
  const { objects } = await graphql(query, { id, cursor }, signal)
  const items = objects.nodes.map((node) => {
    const raw = node.asMoveObject.contents.json
    return kind === 'Site' ? { id: raw.id, kind: 'Site', name: raw.name } : blobRecord(raw)
  })
  return { items, next: objects.pageInfo.hasNextPage ? objects.pageInfo.endCursor : null }
}

export async function refreshBlobs(ids, signal) {
  const safe = ids.map(objectId).filter(Boolean)
  if (!safe.length) return []
  const { multiGetObjects } = await graphql(
    `query Watched {
   multiGetObjects(keys:[${safe.map((id) => '{address:"' + id + '"}').join(',')}]) {
    asMoveObject{contents{type{repr} json}}
   }
 }`,
    {},
    signal,
    { partial: true },
  )
  return multiGetObjects.flatMap((node) => {
    const content = node?.asMoveObject?.contents
    return content?.type.repr === BLOB ? [blobRecord(content.json)] : []
  })
}
