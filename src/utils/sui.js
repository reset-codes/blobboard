// Mainnet object and package IDs from https://docs.wal.app/docs/network-reference
export const RPC = import.meta.env?.VITE_SUI_GRAPHQL || 'https://graphql.mainnet.sui.io/graphql'
export const SYSTEM = '0x2134d52768ea07e8c43570ef975eb3e4c27a39fa6396bef985b5abc58d03ddd2'
export const STAKING = '0x10b9d30c28448939ce6c4d6c6e0ffce4a7f8a4ada8248bdad09ef8b70e4a3904'
export const WALRUS = '0xfdc88f7d7cf30afab2f82e8380d11ee8f70efb90e863d1de8616fae1bb09ea77'
export const BLOB = WALRUS + '::blob::Blob'
export const SITE = '0x26eb7ee8688da02c5f671679524e379f0b837a12f1d1d799f255b7eea260ad27::site::Site'

// Older WebKit releases do not support AbortSignal.any or AbortSignal.timeout.
export async function request(url, { signal, timeout = 10000, format = 'json', ...options } = {}) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, timeout)
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (format === 'headers') return { status: response.status, headers: response.headers }
    if (!response.ok) throw new Error('HTTP ' + response.status)
    return await response[format]()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export async function graphql(query, variables = {}, signal, { partial = false, timeout } = {}) {
  const { data, errors } = await request(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal,
    timeout,
  })
  if (!data || (!partial && errors?.length))
    throw new Error(errors?.[0]?.message || 'Sui data unavailable')
  return data
}

export function objectId(input) {
  if (typeof input !== 'string') return null
  const id = input.trim().toLowerCase()
  if (!/^(0x)?[0-9a-f]{64}$/.test(id)) return null
  return id.startsWith('0x') ? id : '0x' + id
}
