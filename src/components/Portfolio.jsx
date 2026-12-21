import { useEffect, useState } from 'react'
import {
  Box,
  CalendarClock,
  Database,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  Search,
  Star,
  ArrowRight,
} from 'lucide-react'
import { accountPage, EXAMPLES, objectId } from '../utils/walrus'
import { bytes, shortId, status } from '../utils/renewal'
import { portfolioTotals, compare, matches, exportRecords, reviewSmallBlobs } from '../utils/portfolio'
import { Stat } from './Stats'
import { Badge, Id } from './Shared'
import { Pagination } from './Network'
import { SitesTable } from './SitesTable'

export function Filter({ filter, setFilter, term, setTerm, label, small }) {
  return (
    <div className="actions">
      <label className="filter">
        <Search size={16} />
        <input
          type="search"
          placeholder={label}
          aria-label={label}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <select
        className="secondary"
        aria-label="Filter by status"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      >
        <option value="all">All statuses</option>
        <option value="active">Active</option>
        <option value="soon">Renew soon</option>
        {small && <option value="small">Active under 10 MB</option>}
        <option value="expired">Expired</option>
        <option value="unknown">Needs review</option>
      </select>
    </div>
  )
}

function BlobsTable({ list, board, open, saveMany, items, more }) {
  const [filter, setFilter] = useState('all')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  const [sizeSort, setSizeSort] = useState(false)
  const { network, now } = board
  const limit = 10
  const batches = board.timing ? reviewSmallBlobs(list.items, network, now) : []
  const rows = list.items
    .filter((i) => matches(i, filter, term, network, now))
    .sort((a, b) => (sizeSort ? b.size - a.size : compare(a, b, network, now)))
  const pos = Math.min(page, Math.max(0, Math.ceil(rows.length / limit) - 1))
  const slice = rows.slice(pos * limit, (pos + 1) * limit)
  const tracked = new Set(items.map((i) => i.id))
  const add = slice.filter((i) => !tracked.has(i.id) && i.certified && i.end > network.epoch)
  const update = (setter) => (value) => {
    setPage(0)
    setter(value)
  }
  return (
    <div>
      {batches.length > 0 && (
        <details className="batch-hint">
          <summary>
            Review small uploads · {batches.reduce((n, g) => n + g.files, 0)} active blobs with matching
            terms
          </summary>
          <p className="muted">
            Each stored blob carries metadata. For future uploads under 10 MB with the same lifetime,
            consider a shared Quilt if they can be renewed and deleted together. Some records may already
            be quilts.
          </p>
          {batches.map((group) => (
            <p key={group.end + String(group.deletable)}>
              <strong>Epoch #{group.end}</strong> · {group.deletable ? 'Deletable' : 'Permanent'} ·{' '}
              {group.files} blobs · {bytes(group.bytes)} in files · {bytes(group.encoded)} encoded
            </p>
          ))}
          <div className="actions">
            <button
              className="link"
              onClick={() => {
                setTerm('')
                update(setFilter)('small')
              }}
            >
              Filter all active blobs under 10 MB
            </button>
            <a
              href="https://docs.wal.app/docs/system-overview/storage-costs#reducing-costs-for-small-blobs-with-quilt"
              className="link"
              target="_blank"
              rel="noreferrer"
            >
              Quilt guide <ExternalLink size={13} />
            </a>
          </div>
        </details>
      )}
      <div className="row toolbar">
        <Filter
          small
          filter={filter}
          term={term}
          setFilter={update(setFilter)}
          setTerm={update(setTerm)}
          label="Object or blob ID"
        />
        <div className="actions">
          <button
            className="secondary"
            title="Watch active blobs on this page"
            disabled={!board.timing || !add.length}
            onClick={() => saveMany(add)}
          >
            <Star size={15} />
            {add.length ? 'Watch active (' + add.length + ')' : 'Watch active'}
          </button>
          <button
            className="secondary"
            disabled={!rows.length}
            onClick={() => exportRecords(rows, board, 'walrus-blobs')}
          >
            <Download size={15} /> CSV
          </button>
        </div>
      </div>
      {list.error && (
        <p className="notice">
          Couldn’t load blobs.{' '}
          <button className="link" onClick={more}>
            Retry
          </button>
        </p>
      )}
      {slice.length > 0 && (
        <div className="table-scroll">
          <button
            className="mobile-sort link"
            onClick={() => {
              setSizeSort(!sizeSort)
              setPage(0)
            }}
          >
            Sort by {sizeSort ? 'next renewal' : 'largest file'} ↓
          </button>
          <table className="owned-blobs">
            <thead>
              <tr>
                <th>Blob object</th>
                <th>Status</th>
                <th>
                  <button
                    title="Change sort order"
                    onClick={() => {
                      setSizeSort(!sizeSort)
                      setPage(0)
                    }}
                  >
                    File size {sizeSort ? '↓' : ''}
                  </button>
                </th>
                <th>Encoded</th>
                <th>
                  <button
                    onClick={() => {
                      setSizeSort(false)
                      setPage(0)
                    }}
                  >
                    End epoch {!sizeSort ? '↑' : ''}
                  </button>
                </th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((item) => (
                <tr key={item.id}>
                  <td>
                    <button className="link mono" onClick={() => open(item.id)}>
                      {shortId(item.id)}
                    </button>
                  </td>

                  <td>
                    <Badge state={status(item, network, now)} />
                  </td>
                  <td data-label="File size">{bytes(item.size)}</td>
                  <td data-label="Encoded">{bytes(item.stored)}</td>
                  <td data-label="Ends">#{item.end}</td>
                  <td>
                    <button
                      className="link"
                      disabled={tracked.has(item.id)}
                      onClick={() => saveMany([item])}
                    >
                      <Star size={15} fill={tracked.has(item.id) ? 'currentColor' : 'none'} />
                      {tracked.has(item.id) ? 'Saved' : 'Watch'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!rows.length && !list.busy && !list.error && (
        <div className="no-results">
          {list.items.length
            ? 'No matching results in the loaded records.'
            : 'No directly owned blobs found.'}
        </div>
      )}
      <Pagination page={pos} limit={limit} total={rows.length} change={setPage} />
      {list.busy ? (
        <p className="muted" role="status">
          Reading public records…
        </p>
      ) : list.next && !list.error ? (
        <button className="secondary" onClick={more}>
          Load more blobs
        </button>
      ) : null}
    </div>
  )
}

const initial = { items: [], busy: true, next: null }
function useAccountRecords(address, kind) {
  const [list, setList] = useState(initial)
  const [request, setRequest] = useState({ cursor: null })
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      try {
        const { items, next } = await accountPage(address, kind, request.cursor, signal)
        if (signal.aborted) return
        setList((prev) => {
          const records = new Map(prev.items.map((i) => [i.id, i]))
          for (const item of items) records.set(item.id, item)
          return { items: [...records.values()], next, busy: false }
        })
      } catch {
        if (!signal.aborted) setList((prev) => ({ ...prev, error: true, busy: false }))
      }
    }, 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [address, kind, request])

  function more() {
    setList((prev) => ({ ...prev, busy: true, error: false }))
    setRequest({ cursor: list.next })
  }
  return { ...list, more }
}

function Records({ address, board, items, open, saveMany, rescan }) {
  const records = { Blob: useAccountRecords(address, 'Blob'), Site: useAccountRecords(address, 'Site') }
  const [kind, setKind] = useState('Blob')
  const { network, now, timing } = board
  const partial = records.Blob.next || records.Blob.busy || records.Blob.error
  const counts = portfolioTotals(records.Blob.items, network, now)
  const available =
    timing && ((!records.Blob.error && !records.Blob.busy) || records.Blob.items.length > 0)
  return (
    <>
      <div className="row toolbar">
        <div className="actions">
          <Id id={address} />
          <Id id={new URL('#portfolio/' + address, location.href).href} label="Copy portfolio link" />
          <a
            className="link"
            target="_blank"
            rel="noreferrer"
            href={'https://suiscan.xyz/mainnet/account/' + address}
          >
            Suiscan <ExternalLink size={14} />
          </a>
        </div>
        <button className="secondary" onClick={rescan}>
          <RefreshCw size={14} /> Rescan
        </button>
      </div>
      <div className="stats">
        <Stat
          title="Active blobs"
          tint="purple"
          icon={Box}
          value={available ? counts.active : null}
          detail={records.Blob.items.length + ' records loaded'}
        />
        <Stat
          title="File sizes"
          tint="blue"
          icon={HardDrive}
          value={available ? bytes(counts.bytes) : null}
          detail="Active blobs"
        />
        <Stat
          title="Encoded size"
          tint="teal"
          icon={Database}
          value={available ? bytes(counts.encoded) : null}
          detail="Active reservations"
        />
        <Stat
          title="Renew soon"
          tint="orange"
          icon={CalendarClock}
          value={available ? counts.soon : null}
          detail="Within 14 days"
        />
      </div>
      <p className="muted">
        {!timing ? 'Current epoch unavailable. Active totals need a live reading. ' : ''}
        {partial ? 'Partial results. Totals cover only loaded records. ' : ''}Only directly owned Mainnet
        objects are included. Wrapped and shared uploads may be missing. Each registration counts
        separately.
      </p>
      <section className="panel table-panel">
        <div className="section-links">
          {['Blob', 'Site'].map((k) => (
            <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k}s{' '}
              <span className="count">
                {records[k].items.length}
                {records[k].next ? ' +' : ''}
              </span>
            </button>
          ))}
        </div>
        <div hidden={kind !== 'Blob'}>
          <BlobsTable
            list={records.Blob}
            {...{ open, board, items, saveMany }}
            more={records.Blob.more}
          />
        </div>
        <div hidden={kind !== 'Site'}>
          <SitesTable list={records.Site} {...{ address, open, board, items, saveMany }} />
        </div>
      </section>
    </>
  )
}

export function Portfolio({ address, setAddress, fallbackAddress, board, items, open, saveMany }) {
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const rescan = () => setRevision((r) => r + 1)
  function search(id) {
    const clean = objectId(id)
    if (!clean) {
      setError('Enter a full public Sui address.')
      return
    }
    setError('')
    setAddress(clean)
    rescan()
  }
  return (
    <section className="page stack">
      <div className="page-title">
        <h1>Storage portfolio</h1>
        <p className="muted">
          Check blobs and sites owned by a public Sui address. No wallet connection required.
        </p>
      </div>
      <div className="panel address-panel">
        <form
          className="search"
          key={address}
          onSubmit={(e) => {
            e.preventDefault()
            search(e.target.elements.account.value)
          }}
        >
          <Search size={17} />
          <input
            name="account"
            spellCheck="false"
            aria-label="Public Sui address"
            defaultValue={address}
            placeholder="Public Sui address (0x…)"
          />
          <button className="primary">Scan address</button>
        </form>
        <button
          className="link"
          onClick={() => {
            setError('')
            open(EXAMPLES.Blob, { showOwner: true })
          }}
        >
          Try an example <ArrowRight size={15} />
        </button>
      </div>
      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
      {fallbackAddress && (
        <p className="notice">
          No Mainnet object matched this ID. These records belong to the address. The object may have
          been deleted.
        </p>
      )}
      {address ? (
        <Records
          key={address + revision}
          rescan={rescan}
          {...{ address, board, items, open, saveMany }}
        />
      ) : (
        <div className="panel portfolio-intro">
          <img src="/mark.svg" width="62" alt="" />
          <h2>Find uploads and plan renewals</h2>
          <p className="muted">
            Compare original and encoded sizes, filter by expiry, then save the objects you want to
            follow. Only saved items stay in your browser.
          </p>
        </div>
      )}
    </section>
  )
}
