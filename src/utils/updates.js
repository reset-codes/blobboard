import { request } from './sui.js'

export const BLOG = 'https://walrus.xyz/blog/rss.xml'
const repo = { Protocol: 'walrus', Sites: 'walrus-sites' }
const feeds = ['Blog', 'Protocol', 'Sites']

export function validUpdate(item) {
  if (
    !feeds.includes(item?.source) ||
    typeof item.title !== 'string' ||
    !item.title ||
    !Number.isSafeInteger(item.time) ||
    item.time <= 0 ||
    typeof item.url !== 'string'
  )
    return false
  return item.source === 'Blog'
    ? /^https:\/\/walrus\.xyz\/blog\/[a-z0-9_/-]+$/i.test(item.url)
    : item.url.startsWith('https://github.com/MystenLabs/' + repo[item.source] + '/releases/tag/') &&
        /\/mainnet-v[\d.]+$/.test(item.url)
}

// A GitHub rate limit should never hide a newer, successfully fetched blog feed.
export function mergeUpdates(previous, incoming) {
  if (!Array.isArray(incoming?.items) || !incoming.checked) return previous
  const items = [],
    checked = {},
    unavailable = []
  for (const name of feeds) {
    const rows = incoming.items.filter((item) => item?.source === name && validUpdate(item))
    const fresh =
      rows.length &&
      Number.isSafeInteger(incoming.checked[name]) &&
      incoming.checked[name] >= previous.checked[name] &&
      incoming.checked[name] <= Date.now() + 60000
    if (!fresh || incoming.unavailable?.includes?.(name)) unavailable.push(name)
    checked[name] = fresh ? incoming.checked[name] : previous.checked[name]
    items.push(...(fresh ? rows : previous.items.filter((item) => item.source === name)))
  }
  return { items: items.sort((a, b) => b.time - a.time), checked, unavailable }
}

function clean(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(amp|lt|gt|quot|apos|#\d+);/g, (_, code) => {
      if (!code.startsWith('#')) return entities[code]
      const n = Number(code.slice(1))
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
    })
    .trim()
}

// Consume the three plain-text fields in the official RSS feed. Do not render
// feed HTML or follow arbitrary destinations delivered by a third party.
export function blogItems(xml) {
  const rows = []
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const title = clean(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '')
    const url = clean(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '')
    const time = Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1])
    if (title && time && /^https:\/\/walrus\.xyz\/blog\/[a-z0-9_/-]+$/i.test(url)) {
      rows.push({ source: 'Blog', title, url, time })
    }
  }
  return rows.slice(0, 20)
}

export function releases(items, source) {
  return items
    .filter(
      (item) =>
        !item.draft &&
        !item.prerelease &&
        /^mainnet-v[\d.]+$/.test(item.tag_name) &&
        Date.parse(item.published_at),
    )
    .map((item) => ({
      source,
      time: Date.parse(item.published_at),
      title: (source === 'Sites' ? 'Walrus Sites ' : 'Walrus Mainnet ') + item.tag_name.slice(8),
      url: 'https://github.com/MystenLabs/' + repo[source] + '/releases/tag/' + item.tag_name,
    }))
}

export async function fetchUpdates(signal, previous = {}) {
  // Browsers set this automatically. A Worker request without a user agent
  // is rejected by GitHub's REST API.
  const headers =
    typeof document === 'undefined'
      ? { 'User-Agent': 'Blobboard (https://github.com/reset-codes/blobboard)' }
      : undefined
  const entries = await Promise.allSettled(
    feeds.map(async (name) => {
      const rows =
        name === 'Blog'
          ? blogItems(await request(BLOG, { signal, headers, format: 'text' }))
          : releases(
              await request(
                'https://api.github.com/repos/MystenLabs/' + repo[name] + '/releases?per_page=16',
                { signal, headers },
              ),
              name,
            )
      if (!rows.length) throw new Error('No entries')
      return rows
    }),
  )
  const checked = {},
    items = []
  const unavailable = []
  entries.forEach((entry, i) => {
    const source = feeds[i]
    if (entry.status === 'fulfilled') {
      checked[source] = Date.now()
      items.push(...entry.value)
    } else {
      unavailable.push(source)
      checked[source] = previous.checked?.[source] || null
      items.push(...(previous.items ?? []).filter((item) => item.source === source))
    }
  })
  if (!items.length) throw new Error('Updates unavailable')
  return { items: items.sort((a, b) => b.time - a.time), checked, unavailable }
}
