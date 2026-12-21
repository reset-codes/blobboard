import { test } from 'node:test'
import assert from 'node:assert/strict'
import { networkStats } from '../src/utils/network.js'
import { calendar, DAY, reminderTime, status } from '../src/utils/renewal.js'
import { blobId, EXAMPLES, objectId, siteRecord } from '../src/utils/walrus.js'

const start = Date.UTC(2026, 1, 5)
const network = { epoch: 52, start, duration: 14 * DAY }
const now = start + 11 * DAY
const item = { id: EXAMPLES.Blob, certified: true, end: 53 }

test('only accepts full Sui IDs and normalizes their casing', () => {
  assert.equal(objectId('  ' + item.id.toUpperCase()), item.id)
  assert.equal(objectId(item.id.slice(2)), item.id)
  for (const invalid of ['', '0x2', 'z'.repeat(64), 'a'.repeat(65)])
    assert.equal(objectId(invalid), null)
})

test('converts onchain integers into little-endian Walrus blob IDs', () => {
  assert.equal(
    blobId('54344774184050555474878238763660718948061346254881857614513966062460154023182'),
    'Dg12rCCvMb5jmyEDuwZBAahp4YuL3gG9zpSrnFoNJng',
  )
})

test('missing fields remain unavailable and valid zero usage survives', () => {
  const s = networkStats({ used_capacity_size: '0', total_capacity_size: '1000' }, null)
  assert.equal(s.used, 0)
  assert.equal(s.epoch, null)
  assert.equal(s.nodes, null)
  assert.equal(s.capacity, 1000)
  assert.equal(
    networkStats(null, { epoch_state: { '@variant': 'EpochChangeSync', pos0: '15' } }).start,
    null,
  )
})

test('expiry is the start of end_epoch and remaining time excludes elapsed days', () => {
  assert.equal(status(item, network, now).expires, now + 3 * DAY)
  assert.equal(status(item, network, now).text, 'Renew soon')
  assert.equal(status({ ...item, end: 52 }, network, now).text, 'Expired')
  assert.equal(status({ ...item, end: 54 }, network, now).text, 'Certified')
  assert.equal(status({ ...item, certified: false }, network, now).text, 'Uncertified')
  assert.equal(status(item, network, start + 14 * DAY).text, 'Epoch unknown')
  assert.equal(status(item, { epoch: 52 }, now).expires, null)
})

test('calendar escapes text, folds UTF-8 lines and uses UTC', () => {
  const label = 'Hello,𐀀; ' + '💧'.repeat(30) + '\r\nATTENDEE:unknown'
  const event = calendar({ ...item, label }, start + 14 * DAY, start)
  assert.match(event, /DTSTART:20260212T000000Z/)
  assert.ok(event.includes('Hello\\,𐀀\\;'))
  assert.ok(!event.includes('\nATTENDEE:'))
  assert.ok(event.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  assert.equal(calendar(item, now, now), null)
  assert.equal(reminderTime(now + 2 * DAY, now), now + 60000)
})

const site = { id: EXAMPLES.Site, name: 'Example' }
const path = (path, blob_id) => ({ name: { json: { path } }, value: { json: { blob_id } } })
const record = (blob_id, end_epoch, certified_epoch = 51) => ({
  asMoveObject: { contents: { json: { blob_id, certified_epoch, storage: { end_epoch } } } },
})
const paths = { rows: [path('/a', '100'), path('/b', '100'), path('/c', '200')] }

test('groups shared backing blobs, selects longest certified match and earliest renewal', () => {
  const info = siteRecord(site, paths, {
    rows: [record('100', 53), record('200', 55), record('100', 54), record('100', 59, null)],
  })
  assert.equal(info.end, 54)
  assert.equal(info.groups.length, 2)
  assert.deepEqual(info.groups[0].paths, ['/a', '/b'])
})

test('unmatched, uncertified or partial site data cannot produce a renewal date', () => {
  const rows = [record('100', 53), record('200', 55)]
  assert.equal(siteRecord(site, paths, { rows: [record('100', 53)] }).end, null)
  assert.equal(siteRecord(site, paths, { rows: [record('100', 53), record('200', 55, null)] }).end, null)
  assert.equal(siteRecord(site, paths, { rows, partial: true }).end, null)
  assert.equal(siteRecord(site, { ...paths, partial: true }, { rows }).end, null)
  assert.equal(siteRecord(site, { rows: [] }, { rows }).end, null)
})
