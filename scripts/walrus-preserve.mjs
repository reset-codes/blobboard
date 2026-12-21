#!/usr/bin/env node
import { spawnSync } from 'node:child_process'

// site-builder invokes its Walrus binary as `walrus json <request>`.
// A site update can remove a path while another site still uses its blob.
// Keep existing certificates until expiry, including copies shared by other sites.
const [mode, request, ...extra] = process.argv.slice(2)
if (mode !== 'json' || !request || extra.length) {
  throw new Error('Expected one site-builder JSON request.')
}
const { command } = JSON.parse(request)
const operations = Object.keys(command ?? {})
if (operations.length !== 1) throw new Error('Expected one Walrus operation.')

const [operation] = operations
if (operation === 'delete') {
  // The delete response lists the blobs removed. We removed none.
  process.stdout.write('[]\n')
} else if (['info', 'read', 'blobId', 'store', 'storeQuilt', 'extend'].includes(operation)) {
  const result = spawnSync('walrus', [mode, request], { stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} else {
  throw new Error('Unsupported Walrus operation. Check the site-builder version.')
}
