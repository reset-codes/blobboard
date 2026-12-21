import { createServer } from 'node:http'
import { createGateway } from './worker.js'

const gateway = createGateway({ coalesce: true })
const port = Number(process.env.PORT || 8787)
const origin = 'http://127.0.0.1:' + port
const server = createServer(async (req, res) => {
  try {
    const url = new URL(origin + req.url)
    const response = await gateway.fetch(new Request(url, { method: req.method }))
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(await response.text())
  } catch {
    res.writeHead(400).end()
  }
})
server.listen(port, '127.0.0.1', () =>
  console.log('Blobboard public feeds on ' + origin + '/v1/network'),
)
