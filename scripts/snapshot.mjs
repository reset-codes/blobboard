import { readFile, writeFile, rename } from 'node:fs/promises'
import {
  fetchNetwork,
  fetchActivity,
  fetchOperators,
  completeNetwork,
  MAX_AGE,
} from '../src/utils/network.js'
import { fetchHistory } from '../src/utils/history.js'
import { fetchUpdates } from '../src/utils/updates.js'

const file = new URL('../src/snapshot.json', import.meta.url)
const previous = JSON.parse(await readFile(file, 'utf8'))
const network = await fetchNetwork()
if (!completeNetwork(network) || Date.now() - network.timestamp > MAX_AGE)
  throw new Error('Incomplete or stale network snapshot')
const [history, operators, activity, updates] = await Promise.all([
  fetchHistory(network, previous.history),
  fetchOperators(network.members),
  fetchActivity(),
  fetchUpdates(),
])
if (
  history.length < 90 ||
  Object.keys(operators).length !== network.nodes ||
  updates.unavailable.length ||
  activity.length === 0
)
  throw new Error('Incomplete snapshot. Keeping last known good data.')
const snapshot = { network, history, operators, activity, updates }
await writeFile(new URL(file.href + '.tmp'), JSON.stringify(snapshot, null, 2) + '\n')
await rename(new URL(file.href + '.tmp'), file)
console.log(
  new Date(network.timestamp).toISOString(),
  network.checkpoint,
  history.length,
  'samples',
  network.nodes,
  'operators',
  updates.items.length,
  'updates',
)
