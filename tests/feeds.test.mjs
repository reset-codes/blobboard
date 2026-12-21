import test from 'node:test'
import assert from 'node:assert/strict'
import { blogItems, releases, fetchUpdates, mergeUpdates } from '../src/utils/updates.js'
import snapshot from '../src/snapshot.json' with { type: 'json' }
import { createGateway } from '../api/worker.js'

const rss =
  '<item><title><![CDATA[Walrus &amp; Sui]]></title><link>https://walrus.xyz/blog/example/</link><pubDate>Tue, 01 Dec 2026 12:00:00 GMT</pubDate></item>'
const release = { tag_name: 'mainnet-v1.6.2', published_at: '2026-12-02T10:20:02Z' }
const url = (name) => 'https://test.example/v1/' + name

test('news accepts plain titles on official domains and stable mainnet releases only', () => {
  const items = blogItems(
    rss + rss.replace('walrus.xyz', 'walrus.xyz.example.com') + rss.replace('https:', 'javascript:'),
  )
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Walrus & Sui')
  const builds = releases(
    [
      release,
      { ...release, draft: true },
      { ...release, prerelease: true },
      { ...release, tag_name: 'testnet-v3' },
    ],
    'Sites',
  )
  assert.equal(builds.length, 1)
  assert.equal(builds[0].title, 'Walrus Sites v1.6.2')
  assert.equal(builds[0].url, 'https://github.com/MystenLabs/walrus-sites/releases/tag/mainnet-v1.6.2')
})

test('one unavailable news source keeps its own dated entries and label', async (t) => {
  const old = snapshot.updates
  t.mock.method(globalThis, 'fetch', async (uri) =>
    uri.includes('walrus.xyz')
      ? new Response(rss)
      : uri.includes('walrus-sites')
        ? Response.json([release])
        : new Response('', { status: 429 }),
  )
  const fetched = await fetchUpdates(undefined, old)
  const value = mergeUpdates(old, fetched)
  assert.deepEqual(value.unavailable, ['Protocol'])
  assert.equal(value.checked.Protocol, old.checked.Protocol)
  assert.equal(value.items.find((i) => i.source === 'Blog').title, 'Walrus & Sui')
  assert.ok(value.items.some((i) => i.source === 'Protocol'))
})

test('only fixed public paths are served, with no lookups, requests or query parameters forwarded', async () => {
  const api = createGateway()
  for (const name of [
    'network?address=1234',
    'inspect',
    'address',
    'blob',
    'unknown',
    'constructor',
    'operators/other',
  ]) {
    const response = await api.fetch(new Request(url(name)))
    assert.equal(response.status, 404)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
  const response = await api.fetch(new Request(url('network'), { method: 'POST' }))
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('Allow'), 'GET')
})

test('gateway coalesces public reads, caches successes for the exact TTL and emits CORS', async () => {
  let now = 0,
    calls = 0
  const api = createGateway({
    coalesce: true,
    clock: () => now,
    loaders: {
      activity: async () => {
        calls++
        return snapshot.activity
      },
    },
  })
  const fetch = () => api.fetch(new Request(url('activity')))
  const [a, b] = await Promise.all([fetch(), fetch()])
  assert.equal(a.status, 200)
  assert.deepEqual(await a.json(), await b.json())
  assert.equal(a.headers.get('Access-Control-Allow-Origin'), '*')
  assert.equal(calls, 1)
  now = 35000
  assert.equal((await fetch()).headers.get('Cache-Control'), 'public, max-age=25')
  assert.equal(calls, 1)
  now = 60000
  await fetch()
  assert.equal(calls, 2)
})

test('gateway errors and incomplete network states never replace usable readings', async () => {
  let calls = 0
  const api = createGateway({
    loaders: {
      network: async () => {
        calls++
        if (calls === 1) throw new Error('private upstream detail')
        return { used: 0 }
      },
    },
  })
  for (let i = 0; i < 2; i++) {
    const r = await api.fetch(new Request(url('network')))
    assert.equal(r.status, 503)
    assert.equal(r.headers.get('Cache-Control'), 'no-store')
    assert.doesNotMatch(await r.text(), /private/)
  }
  assert.equal(calls, 2)
})
