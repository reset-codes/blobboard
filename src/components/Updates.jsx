import {
  Newspaper,
  Package,
  Globe,
  ArrowRight,
  ArrowUpRight,
  Search,
  BookOpen,
  Calculator,
  Compass,
  CalendarDays,
} from 'lucide-react'
import { useState } from 'react'
import { dateLabel } from '../utils/renewal'
import { Pagination } from './Network'

const channels = {
  Blog: { icon: Newspaper, label: 'Walrus blog', color: 'purple' },
  Protocol: { icon: Package, label: 'Protocol', color: 'teal' },
  Sites: { icon: Globe, label: 'Walrus Sites', color: 'blue' },
}
const resources = [
  ['Developer docs', 'Start integrating Walrus', 'https://docs.wal.app/', BookOpen, 'blue'],
  [
    'Cost calculator',
    'Estimate encoded storage fees',
    'https://costcalculator.wal.app/',
    Calculator,
    'teal',
  ],
  ['Ecosystem', 'Explore projects using Walrus', 'https://walrus.xyz/ecosystem/', Compass, 'purple'],
  [
    'Release schedule',
    'See upcoming upgrades',
    'https://walrus.xyz/network-release-schedule/',
    CalendarDays,
    'orange',
  ],
]

function Story({ item }) {
  const channel = channels[item.source]
  if (
    !channel ||
    !/^https:\/\/(walrus\.xyz\/blog\/|github\.com\/MystenLabs\/walrus(-sites)?\/releases\/tag\/)/.test(
      item.url,
    )
  )
    return null
  const Icon = channel.icon
  return (
    <a className={'story ' + channel.color} href={item.url} target="_blank" rel="noreferrer">
      <span className="tile">
        <Icon size={18} />
      </span>
      <span>
        <small>
          {channel.label} · {dateLabel(item.time, 'UTC')}
        </small>
        <strong>{item.title}</strong>
      </span>
      <ArrowUpRight size={15} />
    </a>
  )
}

export function Headlines({ board }) {
  const { items } = board.updates
  const latest = Object.keys(channels)
    .map((source) => items.find((item) => item.source === source))
    .filter(Boolean)
    .sort((a, b) => b.time - a.time)
  return (
    <section className="panel headlines">
      <div className="row">
        <h2>Walrus updates</h2>
        <a className="link" href="#updates">
          All updates <ArrowRight size={14} />
        </a>
      </div>
      {latest.map((item) => (
        <Story key={item.url} item={item} />
      ))}
      {(!board.checked.updates || board.updates.unavailable.length > 0) && (
        <div className="footnote">Saved headlines</div>
      )}
    </section>
  )
}

export function Updates({ board }) {
  const [term, setTerm] = useState('')
  const [filter, setFilter] = useState('All')
  const [page, setPage] = useState(0)
  const { items, checked, unavailable } = board.updates
  const visible = items.filter(
    (item) =>
      (filter === 'All' || item.source === filter) &&
      item.title.toLowerCase().includes(term.toLowerCase().trim()),
  )
  const index = Math.max(0, Math.min(page, Math.ceil(visible.length / 8) - 1))
  return (
    <div className="page stack">
      <div className="page-title">
        <h1>Walrus updates</h1>
        <p className="muted">Official announcements, engineering posts and Mainnet releases.</p>
      </div>
      <div className="stats">
        {resources.map(([name, description, url, Icon, tint]) => (
          <a key={url} className={'panel resource ' + tint} href={url} target="_blank" rel="noreferrer">
            <span className="tile">
              <Icon size={18} />
            </span>
            <strong>
              {name} <ArrowUpRight size={14} />
            </strong>
            <small>{description}</small>
          </a>
        ))}
      </div>
      <section className="panel">
        <div className="row toolbar">
          <div className="section-links">
            {['All', ...Object.keys(channels)].map((key) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key)
                  setPage(0)
                }}
              >
                {channels[key]?.label || 'All'}
              </button>
            ))}
          </div>
          <label className="filter">
            <Search size={16} />
            <input
              aria-label="Search updates"
              type="search"
              value={term}
              placeholder="Search updates"
              onChange={(e) => {
                setTerm(e.target.value)
                setPage(0)
              }}
            />
          </label>
        </div>
        {visible.slice(index * 8, index * 8 + 8).map((item) => (
          <Story key={item.url} item={item} />
        ))}
        {!visible.length && (
          <p className="no-results">No matching updates. Try another search or source.</p>
        )}
        <Pagination page={index} total={visible.length} limit={8} change={setPage} />
        <p className="footnote">
          {Object.keys(channels)
            .map(
              (key) =>
                channels[key].label +
                ' · ' +
                (!board.checked.updates || unavailable.includes(key) ? 'saved ' : 'checked ') +
                dateLabel(checked[key]),
            )
            .join('  /  ')}
        </p>
      </section>
    </div>
  )
}
