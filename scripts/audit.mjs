import { parseArgs } from 'node:util'
import { describeReport, inspectSite, siteReport } from '../src/utils/audit.js'
import { fetchNetwork } from '../src/utils/network.js'
import { LookupError } from '../src/utils/walrus.js'

const help = 'Usage: npm run audit:site -- <wal.app URL | name.sui | site ID> [--days 14] [--json]'
const args = process.argv.slice(2)
try {
  const { values, positionals } = parseArgs({
    args,
    options: {
      days: { type: 'string', default: '14' },
      json: { type: 'boolean' },
      help: { type: 'boolean' },
    },
    allowPositionals: true,
  })
  if (values.help) console.log(help)
  else {
    const days = Number(values.days)
    if (positionals.length !== 1 || !Number.isInteger(days) || days < 1 || days > 3650)
      throw new LookupError(help)
    const signal = AbortSignal.timeout(45000)
    const [item, network] = await Promise.all([
      inspectSite(positionals[0], signal),
      fetchNetwork(signal),
    ])
    const report = siteReport(item, network, Date.now(), { days })
    console.log(values.json ? JSON.stringify(report, null, 2) : describeReport(report))
    process.exitCode = { covered: 0, attention: 1, unverified: 2 }[report.result]
  }
} catch (error) {
  const message =
    error instanceof LookupError
      ? error.message
      : error.code?.startsWith('ERR_PARSE_ARGS')
        ? help
        : 'Mainnet verification failed. Try again later.'
  if (args.includes('--json')) console.log(JSON.stringify({ result: 'unverified', message }))
  else console.error(message)
  process.exitCode = 2
}
