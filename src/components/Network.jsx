import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  Clock3,
  Download,
  ExternalLink,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { bytes, dateLabel, shortId, DAY } from '../utils/renewal'
import { exportCsv, checkpointURL } from '../utils/export'
import { Chart } from './Chart'
import { Epochs } from './Epochs'
import { Stats, Fresh } from './Stats'
import { SYSTEM, STAKING } from '../utils/sui'

export function Pagination({ page, limit, total, change }) {
  const end = Math.min((page + 1) * limit, total)
  return (
    total > limit && (
      <div className="pager">
        <span>
          {page * limit + 1}–{end} of {total}
        </span>
        <button
          aria-label="Previous page"
          className="icon-btn"
          disabled={page === 0}
          onClick={() => change(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <button
          aria-label="Next page"
          className="icon-btn"
          disabled={end >= total}
          onClick={() => change(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    )
  )
}

export function Commitment({ network, compact }) {
  const [page, setPage] = useState(0)
  const limit = 6
  const { reservations, capacity, epoch, duration, start } = network
  const data = reservations.slice(page * limit, (page + 1) * limit)
  const when = (n) => start + (n - epoch) * duration
  const download = () =>
    exportCsv(
      [
        ['Epoch', 'Estimated start UTC', 'Reserved bytes', 'As of checkpoint'],
        ...reservations.map((row) => [
          row.epoch,
          new Date(when(row.epoch)).toISOString(),
          row.used,
          network.sources.reservations.checkpoint,
        ]),
      ],
      'walrus-reservations',
    )
  return (
    <section className="panel commitments">
      <div className="row">
        <h2>Reserved storage</h2>
        {compact ? (
          <a className="link" href="#network">
            Explore <ArrowRight size={14} />
          </a>
        ) : (
          <button
            className="icon-btn"
            aria-label="Export reservations"
            title="Export reservations"
            onClick={download}
          >
            <Download size={16} />
          </button>
        )}
      </div>
      <p className="muted">Space already booked for each epoch.</p>
      <div className="reservation-list">
        {data.map((row) => (
          <div
            key={row.epoch}
            className="reservation"
            title={
              'Epoch ' +
              row.epoch +
              ' · starts around ' +
              dateLabel(when(row.epoch)) +
              ' · ' +
              row.used.toLocaleString('en-US') +
              ' bytes'
            }
          >
            <span>{row.epoch === epoch ? 'Now' : '#' + row.epoch}</span>
            <div className="booking-track">
              <span style={{ width: Math.min(100, (100 * row.used) / capacity) + '%' }} />
            </div>
            <b>{bytes(row.used)}</b>
          </div>
        ))}
      </div>
      {!data.length && <p className="muted">The system returned no reservation schedule.</p>}
      {compact ? (
        <p className="footnote">
          Bars use current capacity as the scale. New bookings and extensions can change these amounts.
        </p>
      ) : (
        <Pagination page={page} change={setPage} total={reservations.length} limit={limit} />
      )}
    </section>
  )
}

function Operators({ board }) {
  const { network, operators } = board
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState('shards')
  const limit = 10
  const label = (m) => operators[m.id] || shortId(m.id)
  const rows = network.members.filter((m) =>
    (label(m) + ' ' + m.id).toLowerCase().includes(filter.trim().toLowerCase()),
  )
  if (sort === 'name') rows.sort((a, b) => label(a).localeCompare(label(b)))
  if (sort === 'change')
    rows.sort((a, b) => Math.abs(b.shards - b.previous) - Math.abs(a.shards - a.previous))
  const activePage = Math.min(page, Math.max(0, Math.ceil(rows.length / limit) - 1))
  function download() {
    exportCsv(
      [
        ['Node', 'Object ID', 'Shards', 'Previous shards', 'Share %', 'Checkpoint'],
        ...rows.map((m) => [
          label(m),
          m.id,
          m.shards,
          m.previous,
          (100 * m.shards) / network.shards,
          network.sources.committee.checkpoint,
        ]),
      ],
      'walrus-committee',
    )
  }
  return (
    <section className="panel table-panel">
      <div className="row toolbar">
        <h2>
          Storage committee <span className="count">{rows.length}</span>
        </h2>
        <div className="actions">
          <label className="filter">
            <Search size={16} />
            <input
              type="search"
              placeholder="Find a node"
              aria-label="Filter nodes"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                setPage(0)
              }}
            />
          </label>
          <select
            className="secondary"
            aria-label="Sort nodes"
            value={sort}
            onChange={(e) => {
              setPage(0)
              setSort(e.target.value)
            }}
          >
            <option value="shards">Most shards</option>
            <option value="change">Largest change</option>
            <option value="name">Name A–Z</option>
          </select>
          <button className="icon-btn" title="Export nodes" aria-label="Export nodes" onClick={download}>
            <Download size={16} />
          </button>
        </div>
      </div>
      <div className="table-scroll">
        <table className="operator-table">
          <thead>
            <tr>
              <th>Operator</th>
              <th>Node ID</th>
              <th>Shards</th>
              <th>Change vs. prior epoch</th>
              <th>Shard share</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(activePage * limit, (activePage + 1) * limit).map((m) => (
              <tr key={m.id}>
                <td>
                  <strong>{label(m)}</strong>
                </td>
                <td>
                  <a
                    className="mono"
                    href={'https://suiscan.xyz/mainnet/object/' + m.id}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortId(m.id)} <ArrowUpRight size={13} />
                  </a>
                </td>
                <td data-label="Shards">{m.shards}</td>
                <td data-label="Change">
                  {m.previous == null
                    ? '—'
                    : (m.previous < m.shards ? '+' : '') + (m.shards - m.previous)}
                </td>
                <td data-label="Share">{((100 * m.shards) / network.shards).toFixed(2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="no-results">No nodes match this search.</p>}
      <Pagination change={setPage} limit={limit} page={activePage} total={rows.length} />
    </section>
  )
}

export function Activity({ board, open, compact }) {
  const { activity, checked } = board
  return (
    <section className="panel activity">
      <div className="row">
        <h2>Recent certifications</h2>
        {compact ? (
          <a className="link" href="#network/activity">
            View all <ArrowRight size={14} />
          </a>
        ) : (
          <span className="muted">{checked.activity ? 'Sui events' : 'Saved events'}</span>
        )}
      </div>
      <div className="event-rows">
        {activity.slice(0, compact ? 5 : 12).map((p) => (
          <div className="event" key={p.digest + p.sequence}>
            <span className={'event-tag ' + (p.extension ? 'blue' : 'teal')}>
              {p.extension ? <Clock3 size={15} /> : <CheckCheck size={15} />}
            </span>
            <button className="mono" onClick={() => open(p.id)}>
              {shortId(p.id)}
            </button>
            <span className="event-action">{p.extension ? 'Extended' : 'Certified'}</span>
            <span className="event-end">Ends #{p.end}</span>
            <a
              title={new Date(p.time).toLocaleString()}
              href={'https://suiscan.xyz/mainnet/tx/' + p.digest}
              target="_blank"
              rel="noreferrer"
            >
              {new Date(p.time).toISOString().slice(11, 19)} <ExternalLink size={13} />
            </a>
          </div>
        ))}
      </div>
      <p className="footnote">
        {checked.activity ? '' : 'Saved results · '}
        {dateLabel(activity[0]?.time, 'UTC')} · Times in UTC. Select an object to check its current term.
      </p>
    </section>
  )
}

function Rates({ network }) {
  const { duration, epoch, start, writePrice, storagePrice, reservations, capacity, used } = network
  return (
    <div className="lower equal">
      <section className="panel">
        <h2>Epoch schedule</h2>
        <dl className="specs">
          <dt>Epoch #{epoch} began</dt>
          <dd>{dateLabel(start)}</dd>
          <dt>Next transition · estimated</dt>
          <dd>{dateLabel(start + duration)}</dd>
          <dt>Duration</dt>
          <dd>{duration / DAY} days</dd>
          <dt>Reservation window</dt>
          <dd>{reservations.length} epochs</dd>
          <dt>Available space</dt>
          <dd>{bytes(capacity - used)}</dd>
        </dl>
      </section>
      <section className="panel">
        <div className="row">
          <h2>Protocol rates</h2>
          <a className="link" href="https://costcalculator.wal.app/" target="_blank" rel="noreferrer">
            Calculator <ArrowUpRight size={14} />
          </a>
        </div>
        <dl className="specs">
          <dt>Storage per MiB per epoch</dt>
          <dd>{storagePrice?.toLocaleString('en-US') ?? '—'} FROST</dd>
          <dt>Write per MiB</dt>
          <dd>{writePrice?.toLocaleString('en-US') ?? '—'} FROST</dd>
        </dl>
        <p className="muted">
          Walrus charges for encoded storage. These onchain rates can change as the protocol adjusts to
          its USD pricing target. Sui gas is separate.
        </p>
        <a
          className="link rate-link"
          href="https://docs.wal.app/docs/system-overview/storage-costs"
          target="_blank"
          rel="noreferrer"
        >
          How billing works <ArrowUpRight size={14} />
        </a>
      </section>
    </div>
  )
}

function Sources({ board }) {
  return (
    <section className="panel">
      <h2>Data sources</h2>
      <p className="muted">
        Each reading links to the Sui checkpoint it came from. Fetched every five minutes while this tab
        is visible. Storage measures reserved bytes in decimal units. File sizes can differ because
        Walrus encodes data.
      </p>
      {Object.entries(board.network.sources).map(([name, source]) => (
        <div className="source-line" key={name}>
          <a
            href={'https://suiscan.xyz/mainnet/object/' + (name === 'timing' ? STAKING : SYSTEM)}
            target="_blank"
            rel="noreferrer"
          >
            {
              {
                storage: 'Storage',
                rates: 'Protocol rates',
                reservations: 'Reservations',
                committee: 'Committee',
                timing: 'Epoch timing',
              }[name]
            }{' '}
            <ArrowUpRight size={13} />
          </a>
          <span>{new Date(source.time).toLocaleString()}</span>
          <a href={checkpointURL(source.checkpoint)} className="link" target="_blank" rel="noreferrer">
            #{source.checkpoint} <ArrowUpRight size={13} />
          </a>
          <span className={'badge ' + (board.stale.includes(name) ? 'warn' : 'good')}>
            {board.stale.includes(name) ? 'Saved' : 'Live'}
          </span>
        </div>
      ))}
      <p className="footnote">
        History uses sampled checkpoints. Missing periods are left blank. Source readings can be
        independently compared with{' '}
        <a
          href="https://docs.wal.app/docs/system-overview/view-system-info"
          target="_blank"
          rel="noreferrer"
        >
          walrus info
        </a>
        .
      </p>
    </section>
  )
}

export function NetworkPage({ board, open, tab }) {
  const sections = {
    overview: 'Overview',
    operators: 'Operators',
    activity: 'Activity',
    sources: 'Sources',
  }
  const current = Object.hasOwn(sections, tab) ? tab : 'overview'
  return (
    <div className="page stack">
      <div className="row page-title">
        <h1>Network</h1>
        <Fresh board={board} />
      </div>
      <Stats board={board} />
      <div className="section-links">
        {Object.entries(sections).map(([key, title]) => (
          <a key={key} href={'#network/' + key} aria-current={current === key ? 'page' : undefined}>
            {title}
          </a>
        ))}
      </div>
      {current === 'overview' && (
        <>
          <div className="lower">
            <Chart board={board} />
            <Commitment network={board.network} />
          </div>
          <Rates network={board.network} />
          <Epochs history={board.history} />
        </>
      )}
      {current === 'operators' && <Operators board={board} />}
      {current === 'activity' && <Activity board={board} open={open} />}
      {current === 'sources' && <Sources board={board} />}
    </div>
  )
}
