import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/walrus-preserve.mjs', import.meta.url))

test('site updates retain all old blobs and forward storage operations to Walrus', (t) => {
  // The only binary on PATH is a local stub. Tests never contact a wallet.
  const dir = mkdtempSync(join(tmpdir(), 'blobboard-deploy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'walrus'), '#!/bin/sh\nprintf "%s\\n" "$1" "$2"\nexit 7\n', { mode: 0o700 })
  const run = (...args) =>
    spawnSync(process.execPath, [script, ...args], { env: { PATH: dir }, encoding: 'utf8' })
  const request = (command) => JSON.stringify({ context: 'testnet', command })
  for (const target of [{ blobIds: ['shared'] }, { objectIds: ['copy'] }]) {
    const result = run('json', request({ delete: target }))
    assert.equal(result.status, 0)
    assert.deepEqual(JSON.parse(result.stdout), [])
  }
  for (const action of ['info', 'read', 'blobId', 'store', 'storeQuilt', 'extend']) {
    const input = request({ [action]: { dryRun: true } })
    const result = run('json', input)
    assert.equal(result.status, 7)
    assert.equal(result.stdout, 'json\n' + input + '\n')
  }
  for (const args of [
    ['delete', '--blob-ids', 'shared'],
    ['json', request({ store: {}, delete: {} })],
    ['json', request({ unknown: {} })],
    ['json', request({ store: {} }), 'extra'],
  ]) {
    const result = run(...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
  }
})
