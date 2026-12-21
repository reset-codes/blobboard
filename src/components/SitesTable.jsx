import { useState, useRef, useEffect } from 'react'
import { ArrowRight, Download, RefreshCw, Star } from 'lucide-react'
import { checkSites } from '../utils/walrus'
import { shortId, status } from '../utils/renewal'
import { exportRecords } from '../utils/portfolio'
import { Badge } from './Shared'
import { Pagination } from './Network'

export function SitesTable({ address, board, list, items, open, saveMany }) {
  const [page, setPage] = useState(0)
  const [results, setResults] = useState({})
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState(false)
  const pending = useRef(null)
  const limit = 10
  const rows = list.items.map((site) => results[site.id] ?? site)
  const current = rows.slice(page * limit, (page + 1) * limit)
  const tracked = new Set(items.map((item) => item.id))
  const active = current.filter(
    (site) => !tracked.has(site.id) && site.end > board.network.epoch && !site.error,
  )
  const busy = progress != null
  useEffect(() => () => pending.current?.abort(), [])

  async function check() {
    const controller = new AbortController()
    pending.current = controller
    setProgress(0)
    setError(false)
    setResults((prev) => {
      const next = { ...prev }
      for (const site of current) delete next[site.id]
      return next
    })
    try {
      await checkSites(
        current.map(({ id, name, kind }) => ({ id, name, kind })),
        address,
        controller.signal,
        (item) => {
          setResults((prev) => ({ ...prev, [item.id]: item }))
          setProgress((n) => n + 1)
        },
      )
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) setProgress(null)
    }
  }

  return (
    <>
      {rows.length > 0 && (
        <>
          <div className="row toolbar">
            <button className="primary" disabled={busy} onClick={check}>
              <RefreshCw className={busy ? 'spin' : ''} size={15} />
              {busy
                ? 'Checking ' + progress + ' / ' + current.length
                : 'Check page (' + current.length + ')'}
            </button>
            <div className="actions">
              {busy ? (
                <button
                  className="secondary"
                  onClick={() => {
                    pending.current?.abort()
                    setProgress(null)
                  }}
                >
                  Cancel
                </button>
              ) : (
                <button
                  className="secondary"
                  onClick={() => saveMany(active)}
                  disabled={!board.timing || !active.length}
                >
                  <Star size={15} />
                  Watch covered{active.length ? ' (' + active.length + ')' : ''}
                </button>
              )}
              <button
                className="secondary"
                disabled={busy}
                onClick={() => exportRecords(rows, board, 'walrus-sites')}
              >
                <Download size={15} /> CSV
              </button>
            </div>
          </div>
          <p className="muted" role="status">
            Check up to ten sites at once against the owner’s certified blobs. Inspect by name on the
            dashboard to include a SuiNS deadline.
          </p>
          {error && (
            <p className="notice" role="alert">
              Couldn’t read the owner’s storage records. Retry the page check.
            </p>
          )}
          <div className="table-scroll">
            <table className="owned-sites">
              <thead>
                <tr>
                  <th>Site</th>
                  <th>Object ID</th>
                  <th>Status</th>
                  <th>Groups matched</th>
                  <th>End epoch</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {current.map((site) => (
                  <tr key={site.id}>
                    <td>
                      <button className="link" onClick={() => open(site.id)}>
                        {site.name || 'Untitled site'}
                      </button>
                    </td>
                    <td className="mono">{shortId(site.id)}</td>
                    <td>
                      {site.checked || site.error ? (
                        <Badge state={status(site, board.network, board.now)} />
                      ) : (
                        <span className="muted">Unchecked</span>
                      )}
                    </td>
                    <td data-label="Matched">
                      {site.groups
                        ? site.groups.filter((group) => group.blob).length + ' / ' + site.groups.length
                        : '—'}
                    </td>
                    <td data-label="Ends">{site.end ? '#' + site.end : '—'}</td>
                    <td>
                      <button className="link" onClick={() => open(site.id)}>
                        Inspect <ArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!busy && <Pagination page={page} limit={limit} total={rows.length} change={setPage} />}
        </>
      )}
      {!rows.length && !list.busy && !list.error && (
        <div className="no-results">No directly owned sites found.</div>
      )}
      {list.error && (
        <p className="notice">
          Couldn’t load sites.{' '}
          <button className="link" onClick={list.more}>
            Retry
          </button>
        </p>
      )}
      {list.busy ? (
        <p className="muted" role="status">
          Reading public records…
        </p>
      ) : list.next && !list.error ? (
        <button className="secondary" disabled={busy} onClick={list.more}>
          Load more sites
        </button>
      ) : null}
    </>
  )
}
