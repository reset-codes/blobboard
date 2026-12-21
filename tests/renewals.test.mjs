import { backup, parseBackup } from '../src/utils/backup.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  checkContent,
  AGGREGATOR,
  checkSites,
  accountPage,
  EXAMPLES,
  LookupError,
  parseInput,
  resolveInput,
  siteRecord,
} from '../src/utils/walrus.js'
import { DAY, calendarBundle, deadlines, watchStatus } from '../src/utils/renewal.js'
import { csv } from '../src/utils/export.js'
import {
  reviewSmallBlobs,
  portfolioTotals,
  recordRows,
  summary,
  matches,
} from '../src/utils/portfolio.js'
import { siteReport, describeReport } from '../src/utils/audit.js'

const exampleOwner = '0x' + 'a'.repeat(64)
const now = Date.UTC(2026, 11, 10)
const network = {
  epoch: 46,
  duration: 14 * DAY,
  start: now - 4 * DAY,
  sources: { timing: { time: now, checkpoint: 1234 } },
}
const id = EXAMPLES.Blob
const site = {
  id,
  kind: 'Site',
  owner: exampleOwner,
  domain: 'blobboard.sui',
  domainEnd: now + 7 * DAY,
  end: 49,
  groups: [{ blobId: 'abc', blob: { id, certified: true, end: 49 }, paths: ['/', '/index.html'] }],
}

test('accepts site URLs including the supplied profile URL, but rejects lookalike domains', () => {
  assert.deepEqual(parseInput('https://frostlytics.wal.app/profile/'), {
    name: 'frostlytics.sui',
    siteOnly: true,
  })
  assert.deepEqual(parseInput('@Blobboard'), { name: 'blobboard.sui', siteOnly: false })
  assert.deepEqual(parseInput('Blobboard.SUI'), parseInput('@blobboard'))
  for (const input of [
    'foo.wal.app.example.com',
    'x..y.sui',
    'https://wal.app/',
    '@-bad',
    'fake") {.sui',
    'x@y.wal.app',
    'foo.wal.app:4000',
  ])
    assert.equal(parseInput(input), null)
})

test('a wal.app URL must resolve to a site even if a SuiNS name targets an address', async (t) => {
  const record = {
    expiration_timestamp_ms: String(Date.now() + DAY),
    target_address: exampleOwner,
    data: { contents: [] },
  }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { nameRecord: { contents: { json: record } } } }),
  )
  assert.equal((await resolveInput('@alice')).isAddress, true)
  await assert.rejects(resolveInput('alice.wal.app'), LookupError)
  record.data.contents.push({ key: 'walrus_site_id', value: id })
  const resolved = await resolveInput('alice.wal.app')
  assert.equal(resolved.id, id)
  assert.equal(resolved.domainEnd, Number(record.expiration_timestamp_ms))
  record.expiration_timestamp_ms = String(Date.now() - 1)
  await assert.rejects(resolveInput('alice.sui'), /expired/)
})

test('address pagination keeps a checkpoint cursor and identifies the requested object type', async (t) => {
  let cursor = null
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const query = JSON.parse(body)
    assert.ok(query.query.includes('::site::Site'))
    assert.equal(query.variables.cursor, cursor)
    const nodes = [{ asMoveObject: { contents: { json: { id, name: 'Owned' } } } }]
    return Response.json({
      data: { objects: { nodes, pageInfo: { hasNextPage: !cursor, endCursor: 'next' } } },
    })
  })
  const first = await accountPage(exampleOwner, 'Site', null)
  assert.equal(first.next, 'next')
  cursor = first.next
  const second = await accountPage(exampleOwner, 'Site', cursor)
  assert.deepEqual(first.items, [{ kind: 'Site', id, name: 'Owned' }])
  assert.equal(second.next, null)
})

test('renewal sorting and calendar exports include the independent SuiNS term', () => {
  assert.equal(watchStatus(site, network, now).text, 'Renew name')
  assert.ok(matches(site, 'soon', 'blobboard', network, now))
  assert.deepEqual(
    deadlines(site, network, now).map((d) => d.domain),
    [true, false],
  )
  const bundle = calendarBundle([site], network, now)
  assert.equal(bundle.match(/BEGIN:VEVENT/g).length, 2)
  assert.equal(bundle.match(/BEGIN:VCALENDAR/g).length, 1)
  assert.match(bundle, /Renew SuiNS name blobboard.sui/)
  assert.doesNotMatch(calendarBundle([site], network, now, false), /Renew Walrus storage/)
  assert.match(
    calendarBundle([{ ...site, label: 'literal END:VEVENT text' }], network, now),
    /END:VEVENT text/,
  )
  assert.equal(calendarBundle([{ ...site, error: true }], network, now), null)
  assert.equal(watchStatus({ ...site, domainChanged: true }, network, now).text, 'Name moved')
  assert.equal(watchStatus({ ...site, domainEnd: now - 1 }, network, now).text, 'Name expired')
  assert.equal(deadlines({ ...site, domainChanged: true }, network, now).length, 1)
  assert.ok(matches({ ...site, domainEnd: now - 1 }, 'expired', '', network, now))
})

test('resaving a site by ID retains its existing name and label', () => {
  const first = summary(site, 'Public dashboard')
  const updated = summary({ kind: 'Site', id, end: 66 }, undefined, first)
  assert.equal(updated.domain, site.domain)
  assert.equal(updated.domainEnd, site.domainEnd)
  assert.equal(updated.label, 'Public dashboard')
  assert.equal(updated.end, 66)
  assert.equal(summary(updated, '').label, '')
})

test('active portfolio totals exclude uncertified, expired and unverified objects', () => {
  const blob = { kind: 'Blob', certified: true, size: 12, stored: 300, end: 47 }
  const rows = [
    blob,
    { ...blob, end: 49 },
    { ...blob, end: 46 },
    { ...blob, certified: false },
    { ...blob, error: true },
  ]
  assert.deepEqual(portfolioTotals(rows, network, now), { active: 2, soon: 1, bytes: 24, encoded: 600 })
  assert.equal(rows.filter((row) => matches(row, 'soon', '', network, now)).length, 1)
})

test('a site report uses the earlier deadline, includes the clock source and rejects partial coverage', () => {
  const report = siteReport(site, network, now)
  assert.equal(report.result, 'attention')
  assert.equal(report.nextUpcoming.type, 'SuiNS')
  assert.equal(report.paths, 2)
  assert.equal(report.clock.checkpoint, 1234)
  assert.match(describeReport(report), /1\/1 storage groups matched/)
  assert.equal(siteReport(site, network, now, { days: 3 }).result, 'covered')
  assert.equal(siteReport(site, network, now, { timing: false }).result, 'unverified')
  assert.equal(siteReport({ ...site, partial: true }, network, now).storageEndEpoch, null)
  assert.equal(siteReport({ ...site, end: 46 }, network, now).result, 'attention')
  assert.equal(
    siteReport(siteRecord(site, { rows: [] }, { rows: [] }), network, now).result,
    'unverified',
  )
  assert.throws(() => siteReport(site, network, now, { days: 0 }), LookupError)
})

test('CSV protects labels and includes separate name dates without inventing stale projections', () => {
  const formatted = csv([['=SUM(1,1)', ' +1', 'a,"b"', '@test', -3]])
  assert.equal(formatted, `"'=SUM(1,1)","' +1","a,""b""","'@test","-3"\r\n`)
  const [keys, data] = recordRows([site], { network, now, timing: false })
  assert.equal(data[keys.indexOf('Name expiry UTC')], new Date(site.domainEnd).toISOString())
  assert.equal(data[keys.indexOf('Estimated expiry UTC')], '')
})

test('content IDs keep their case and checks only send HEAD to the Mainnet aggregator', async (t) => {
  const content = 'Dg12rCCvMb5jmyEDuwZBAahp4YuL3gG9zpSrnFoNJng'
  assert.deepEqual(parseInput(content), { contentId: content })
  assert.deepEqual(parseInput(AGGREGATOR + content), { contentId: content })
  assert.equal(parseInput(content.slice(0, -1) + 'B'), null)
  assert.equal(parseInput('https://other.example/v1/blobs/' + content), null)
  let code = 200
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, AGGREGATOR + content)
    assert.equal(options.method, 'HEAD')
    assert.equal(options.credentials, 'omit')
    return new Response(null, { status: code, headers: { 'Content-Length': '112280112' } })
  })
  assert.equal((await checkContent(content)).size, 112280112)
  code = 404
  const result = await checkContent(content)
  assert.equal(result.success, false)
  assert.equal(result.size, null)
  assert.equal(result.end, undefined)
})

test('the small upload review matches active lifetimes and never estimates savings', () => {
  const blob = { kind: 'Blob', certified: true, end: 50, deletable: true, size: 500, stored: 66000000 }
  const groups = reviewSmallBlobs(
    [
      blob,
      blob,
      { ...blob, end: 51 },
      { ...blob, deletable: false },
      { ...blob, certified: false },
      { ...blob, size: 10000000 },
    ],
    network,
    now,
  )
  assert.deepEqual(groups, [{ files: 2, end: 50, deletable: true, bytes: 1000, encoded: 132000000 }])
})

test('a page of sites shares the owner query and fails closed on changed ownership', async (t) => {
  const sites = [
    { id, kind: 'Site' },
    { id: '0x' + '3'.repeat(64), kind: 'Site' },
  ]
  const results = []
  let ownerReads = 0
  const pageInfo = { hasNextPage: false }
  const json = { blob_id: '30', id, storage: { end_epoch: 52 }, certified_epoch: 40 }
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const { query, variables } = JSON.parse(body)
    if (query.includes('query Blobs')) {
      ownerReads++
      return Response.json({
        data: { objects: { pageInfo, nodes: [{ asMoveObject: { contents: { json } } }] } },
      })
    }
    const address = variables.id === id ? exampleOwner : '0x' + '1'.repeat(64)
    return Response.json({
      data: {
        object: {
          owner: { address: { address } },
          dynamicFields: {
            pageInfo,
            nodes: [{ name: { json: { path: '/a' } }, value: { json: { blob_id: '30' } } }],
          },
        },
      },
    })
  })
  await checkSites(sites, exampleOwner, new AbortController().signal, (row) => results.push(row))
  assert.equal(ownerReads, 1)
  assert.equal(results.find((r) => r.id === id).end, 52)
  assert.equal(results.find((r) => r.id !== id).error, true)
})

test('watchlist portability retains only identifiers and labels, never asserted terms', () => {
  const records = [{ ...site, label: 'Public site' }, site]
  const file = backup(records)
  assert.doesNotMatch(file, /owner|groups|domainEnd|checked|expires|certified/)
  const parsed = JSON.parse(file)
  parsed.items[1].end = 1000
  const result = parseBackup(JSON.stringify(parsed))
  assert.equal(result.length, 1)
  assert.equal(result[0].end, undefined)
  assert.equal(result[0].domain, site.domain)
  assert.throws(() => parseBackup('broken'), /backup/)
  for (const item of [
    { ...site, kind: 'Address' },
    { ...site, id: 'foo' },
    { ...site, domain: 'https://example.org' },
    { ...site, label: 34 },
  ]) {
    assert.throws(() => parseBackup(backup([item])), /invalid/)
  }
})
