import { useState } from 'react'
import { Plus, CalendarPlus, Download, ArrowRight, Box, Globe, Star } from 'lucide-react'
import { watchStatus, deadlines, dateLabel, shortId, calendarBundle } from '../utils/renewal'
import { compare, matches, exportRecords } from '../utils/portfolio'
import { download } from '../utils/export'
import { Badge } from './Shared'
import { Filter } from './Portfolio'
import { Pagination } from './Network'
import { Fresh } from './Stats'
import { Backup } from './Backup'

function next(item, board) {
  return deadlines(item, board.network, board.now)[0]
}

export function Collection({ watch, board, open, add, compact = false }) {
  const [term, setTerm] = useState('')
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const { items, checking } = watch
  const { network, now } = board
  const selected = items
    .filter((item) => matches(item, filter, term, network, now))
    .sort(
      (a, b) =>
        (next(a, board)?.time ?? Infinity) - (next(b, board)?.time ?? Infinity) ||
        compare(a, b, network, now),
    )
  const events = !compact && !checking && calendarBundle(selected, network, now, board.timing)
  const limit = compact ? 4 : 12
  const current = Math.max(0, Math.min(page, Math.ceil(selected.length / limit) - 1))
  const rows = selected.slice(current * limit, (current + 1) * limit)
  const total = items.length
  const content = (
    <section className={'panel watch ' + (compact ? 'mini' : 'full')}>
      {compact ? (
        <div className="row">
          <h2>
            Watchlist <span className="count">{total}</span>
          </h2>
          <a className="link" href="#watchlist">
            Manage <ArrowRight size={15} />
          </a>
        </div>
      ) : (
        total > 0 && (
          <div className="row toolbar">
            <Filter
              term={term}
              setTerm={(q) => {
                setTerm(q)
                setPage(0)
              }}
              filter={filter}
              setFilter={(f) => {
                setFilter(f)
                setPage(0)
              }}
              label="Find an item"
            />
            <div className="actions">
              <button
                className="secondary"
                disabled={!selected.length}
                onClick={() => exportRecords(selected, board, 'blobboard-watchlist')}
              >
                <Download size={15} /> CSV
              </button>
              <button
                className="secondary"
                disabled={!events}
                onClick={() => download(events, 'text/calendar;charset=utf-8', 'walrus-renewals.ics')}
              >
                <CalendarPlus size={16} /> Export reminders
              </button>
            </div>
          </div>
        )
      )}
      {!total ? (
        <div className="empty">
          <Star size={42} color="#503796" fill="#ffda71" />
          <h2>Track your first renewal</h2>
          <p className="muted">Save a blob or site to track its term, or scan an address for uploads.</p>
          <div className="actions">
            <button className="primary" onClick={add}>
              Inspect storage
            </button>
            <a className="secondary" href="#portfolio">
              Scan address
            </a>
          </div>
        </div>
      ) : (
        <>
          {rows.map((item) => {
            const deadline = next(item, board)
            const itemStatus = watchStatus(item, network, now)
            return (
              <button
                className="entry"
                key={item.id}
                onClick={() =>
                  open(item.domainChanged || item.nameError ? item.id : item.domain || item.id, {
                    savedId: item.id,
                  })
                }
              >
                {item.kind === 'Site' ? <Globe size={18} /> : <Box size={18} />}
                <span className="entry-name">
                  {item.label || item.domain || item.name || shortId(item.id)}
                  <small>
                    {item.kind} ·{' '}
                    {item.error
                      ? 'Retry lookup'
                      : item.domainChanged
                        ? 'SuiNS points elsewhere'
                        : item.nameError
                          ? 'Name unverified'
                          : item.end
                            ? 'Ends epoch ' + item.end
                            : 'Check details'}
                  </small>
                </span>
                {deadline && (
                  <span className="deadline">
                    {deadline.domain ? 'Name' : 'Storage'} · {dateLabel(deadline.time)}
                  </span>
                )}
                <Badge state={itemStatus} />
              </button>
            )
          })}
          {!selected.length && <p className="no-results">No saved items match these filters.</p>}
          {!compact && (
            <>
              <Pagination total={selected.length} page={current} limit={limit} change={setPage} />
              <p className="muted">
                {checking ? 'Checking saved items… ' : ''}Sorted by next deadline. Select an item to edit
                or remove it. Exports include filtered items.{' '}
                {board.timing
                  ? 'Storage dates are estimates.'
                  : 'Calendar export includes verified names only while epoch timing is unavailable.'}
              </p>
            </>
          )}
        </>
      )}
    </section>
  )
  if (compact) return content
  return (
    <div className="page stack">
      <div className="page-title row">
        <h1>
          Watchlist <span className="count">{total}</span>
        </h1>
        <Fresh board={board} />
      </div>
      <div className="row toolbar">
        <p className="muted">Saved on this browser. Refresh after renewal to update estimates.</p>
        <button className="primary" onClick={add}>
          <Plus size={16} /> Add item
        </button>
      </div>
      {content}
      <Backup watch={watch} />
    </div>
  )
}
