import { useState } from 'react'
import { ChevronDown, Download, ExternalLink } from 'lucide-react'
import { seriesFor } from '../utils/history'
import { checkpointURL, exportCsv } from '../utils/export'
import { DAY } from '../utils/renewal'

const metrics = {
  used: { name: 'Storage used', unit: 'PB', divisor: 1e15 },
  utilization: { name: 'Utilization', unit: '%', divisor: 1 },
  capacity: { name: 'Capacity', unit: 'PB', divisor: 1e15 },
  storagePrice: { name: 'Storage rate', unit: 'FROST', divisor: 1 },
  writePrice: { name: 'Write rate', unit: 'FROST', divisor: 1 },
}
const fmt = (n, precision) =>
  n.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision })
const date = (t, short) =>
  new Date(t).toLocaleString('en-US', {
    timeZone: 'UTC',
    ...(short
      ? { hour: '2-digit', minute: '2-digit', hour12: false }
      : { month: 'short', day: 'numeric' }),
  })
function downloadHistory(points, days) {
  exportCsv(
    [
      [
        'UTC',
        'Checkpoint',
        'Epoch',
        'Reserved bytes',
        'Capacity bytes',
        'Storage FROST per MiB per epoch',
        'Write FROST per MiB',
      ],
      ...points.map((p) => [
        new Date(p.time).toISOString(),
        p.checkpoint,
        p.epoch,
        p.used,
        p.capacity,
        p.storagePrice,
        p.writePrice,
      ]),
    ],
    'walrus-history-' + days + 'd',
  )
}

function Plot({ rows, metric, days, saved }) {
  const [selected, setSelected] = useState(null)
  const [pinned, setPinned] = useState(false)
  const { divisor, unit } = metrics[metric]
  const prices = unit === 'FROST'
  const first = rows[0],
    last = rows.at(-1)
  const index = selected == null ? rows.length - 1 : Math.min(selected, rows.length - 1)
  const point = rows[index]
  const values = rows.map((p) => p.value / divisor)
  const low = Math.min(...values),
    high = Math.max(...values)
  const range = high - low
  const scale = range === 0 ? Math.max(high * 0.02, 0.01) : range
  const power = 10 ** Math.floor(Math.log10(scale / 4))
  const rawStep =
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20]
      .map((n) => n * power)
      .find((v) => Math.floor(low / v) * v + 4 * v >= high && 4 * v >= scale) ?? scale / 2
  const step = prices ? Math.ceil(rawStep) : rawStep
  const floor = range ? Math.max(0, Math.floor(low / step) * step) : Math.max(0, high - 2 * step)
  const precision = prices ? 0 : Math.max(1, Math.min(6, 1 - Math.floor(Math.log10(step))))
  const fixed = prices ? 0 : Math.max(unit === '%' ? 2 : 3, precision)
  const x = (t) => ((t - first.time) / Math.max(1, last.time - first.time)) * 100
  const y = (n) => 100 - ((n / divisor - floor) / (4 * step)) * 100
  const delta = last.value - first.value
  const deltaText = first.value ? (delta > 0 ? '+' : '') + fmt((delta / first.value) * 100, 2) + '%' : ''
  const spacing = days === 1 ? 6 * 3600000 : days <= 7 ? DAY : 3 * DAY
  const segments = []
  rows.forEach((p, i) => {
    if (!i || p.time - rows[i - 1].time > spacing) segments.push([])
    segments.at(-1).push(p)
  })
  const move = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const pos = (100 * (e.clientX - rect.left)) / rect.width
    setSelected(
      rows.reduce(
        (best, p, i) => (Math.abs(x(p.time) - pos) < Math.abs(x(rows[best].time) - pos) ? i : best),
        0,
      ),
    )
  }
  function clear() {
    setSelected(null)
    setPinned(false)
  }
  const text = fmt(point.value / divisor, fixed) + ' ' + unit
  return (
    <>
      <div className="legend">
        <i />
        <strong>{text}</strong>
        {selected == null ? (
          <>
            {deltaText && <span className="change">{deltaText}</span>}
            <span>
              {prices
                ? metric === 'storagePrice'
                  ? 'per MiB per epoch'
                  : 'per MiB written'
                : 'over period'}
            </span>
          </>
        ) : (
          <span>
            {date(point.time)} · {date(point.time, true)} UTC
          </span>
        )}
      </div>
      <div
        className="plot"
        role="slider"
        tabIndex={0}
        aria-label="Historical observations"
        aria-valuemin={0}
        aria-valuemax={rows.length - 1}
        aria-valuenow={index}
        aria-valuetext={date(point.time) + ', ' + text}
        onPointerMove={(e) => {
          if (!pinned || e.pointerType === 'touch') move(e)
        }}
        onPointerDown={(e) => {
          move(e)
          setPinned(true)
        }}
        onPointerLeave={(e) => {
          if (!pinned && e.pointerType === 'mouse') setSelected(null)
        }}
        onBlur={() => {
          if (!pinned) setSelected(null)
        }}
        onKeyDown={(e) => {
          const next = {
            Home: 0,
            End: rows.length - 1,
            ArrowLeft: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            ArrowDown: index - 1,
          }
          if (Object.hasOwn(next, e.key)) {
            e.preventDefault()
            setPinned(true)
            setSelected(Math.max(0, Math.min(rows.length - 1, next[e.key])))
          }
          if (e.key === 'Escape') clear()
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="gridline" key={i} style={{ bottom: i * 25 + '%' }}>
            <span>
              {fmt(floor + i * step, precision)}
              {unit === '%' ? '%' : ''}
            </span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="under" x2="0" y2="1">
              <stop stopColor="#8661ff" stopOpacity=".32" />
              <stop offset="1" stopColor="#8661ff" stopOpacity=".035" />
            </linearGradient>
          </defs>
          {segments.map((segment) => {
            const path = segment
              .map(
                (p, i) =>
                  (i ? (prices ? 'H' : 'L') : 'M') + x(p.time) + (i && prices ? 'V' : ' ') + y(p.value),
              )
              .join(' ')
            return (
              <g key={segment[0].checkpoint}>
                <path
                  fill="url(#under)"
                  d={path + ' L' + x(segment.at(-1).time) + ' 100 L' + x(segment[0].time) + ' 100Z'}
                />
                <path
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  d={path}
                />
              </g>
            )
          })}
        </svg>
        {[0, 1, 2, 3, 4].map((i) => (
          <span className="tick" key={i} style={{ left: i * 25 + '%' }}>
            {date(first.time + ((last.time - first.time) * i) / 4, days === 1)}
          </span>
        ))}
        {selected != null && (
          <div className="guide" style={{ left: x(point.time) + '%' }}>
            <div className={x(point.time) > 50 ? 'tip right' : 'tip'}>
              {text}
              <br />
              {point.epoch ? 'Epoch ' + point.epoch + ' · ' : ''}
              {date(point.time)}
            </div>
          </div>
        )}
        <span className="point" style={{ left: x(point.time) + '%', top: y(point.value) + '%' }} />
      </div>
      <div className="chart-credit">
        <span>
          {rows.length} samples{segments.length > 1 ? ' · gaps' : ''} · UTC
          {saved ? ' · saved to ' + date(last.time) : ''}
        </span>
        {pinned && (
          <button className="link" onClick={clear}>
            Latest
          </button>
        )}
        <a
          href={checkpointURL(point.checkpoint)}
          target="_blank"
          rel="noreferrer"
          title="View checkpoint on Suiscan"
        >
          #{point.checkpoint} <ExternalLink size={12} />
        </a>
      </div>
    </>
  )
}

export function Chart({ board }) {
  const [metric, setMetric] = useState('used')
  const [days, setDays] = useState(30)
  const { history } = board
  const liveRows = seriesFor(history, days, metric)
  const rows =
    liveRows.length === 1 && history.length > 2
      ? seriesFor(
          history.filter((p) => p.time < liveRows[0].time),
          days,
          metric,
        )
      : liveRows
  const saved =
    board.checked.history === false ||
    board.stale.includes('storage') ||
    rows !== liveRows ||
    rows.at(-1)?.time !== history.at(-1)?.time
  return (
    <section className="panel chart" aria-label="Historical network statistics">
      <div className="row chart-head">
        <div className="metric-picker">
          <h2>{metrics[metric].name}</h2>
          <ChevronDown size={16} />
          <select value={metric} aria-label="Chart metric" onChange={(e) => setMetric(e.target.value)}>
            {Object.entries(metrics).map(([key, m]) => (
              <option key={key} value={key}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="actions">
          <div className="tabs">
            {[1, 7, 30, 90].map((d) => (
              <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>
                {d === 1 ? '24H' : d + 'D'}
              </button>
            ))}
          </div>
          <button
            className="icon-btn"
            aria-label="Download history CSV"
            title="Download history CSV"
            disabled={!rows.length}
            onClick={() => downloadHistory(rows, days)}
          >
            <Download size={16} />
          </button>
        </div>
      </div>
      {rows.length >= 2 ? (
        <Plot key={metric + days} {...{ rows, metric, days, saved }} />
      ) : (
        <p className="muted">
          No complete readings for this period. Try a longer range or refresh network data.
        </p>
      )}
    </section>
  )
}
