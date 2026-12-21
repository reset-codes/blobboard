import { Clock3, Database, HardDrive, Network, RefreshCw, ArrowUpRight } from 'lucide-react'
import { bytes, dateLabel } from '../utils/renewal'
import { checkpointURL } from '../utils/export'

export function Stat({ icon: Icon, title, value, detail, tint, progress, source, stale }) {
  return (
    <article className={'panel stat ' + tint}>
      <div className="stat-top">
        <span className="tile">
          <Icon size={18} />
        </span>
        {title}
        {source && (
          <a
            className="source-id"
            href={checkpointURL(source.checkpoint)}
            target="_blank"
            rel="noreferrer"
            aria-label={(stale ? 'Saved ' : '') + title + ' checkpoint ' + source.checkpoint}
            title={
              'Sui checkpoint ' + source.checkpoint + ' · ' + new Date(source.time).toLocaleString()
            }
          >
            {stale ? <span>Saved</span> : <ArrowUpRight size={15} />}
          </a>
        )}
      </div>
      <div className="metric">{value ?? '—'}</div>
      <div className="stat-foot">{detail}</div>
      {progress != null && (
        <div className="meter">
          <div style={{ width: Math.max(0, Math.min(100, progress * 100)) + '%' }} />
        </div>
      )}
    </article>
  )
}

export function Fresh({ board }) {
  const { network, now, loading, retry, stale } = board
  const age = Math.floor((now - network.timestamp) / 60000)
  const text = loading
    ? 'Refreshing…'
    : stale.length === Object.keys(network.sources).length
      ? 'Saved · ' + dateLabel(network.timestamp)
      : stale.length
        ? 'Partial update'
        : age < 1
          ? 'Updated just now'
          : 'Updated ' + age + 'm ago'
  return (
    <div className="fresh" title={new Date(network.timestamp).toLocaleString()}>
      <span role="status">{text}</span>
      <button className="icon-btn" aria-label="Refresh data" disabled={loading} onClick={retry}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} />
      </button>
    </div>
  )
}

export function Stats({ board }) {
  const { network, now, stale } = board
  const { capacity, used, epoch, duration, start, nodes, shards, sources } = network
  const minutes = Math.ceil((start + duration - now) / 60000)
  const remaining =
    minutes > 0
      ? Math.floor(minutes / 1440) +
        'd ' +
        Math.floor((minutes / 60) % 24) +
        'h ' +
        (minutes % 60) +
        'm left'
      : 'Awaiting transition'
  const storage = { source: sources.storage, stale: stale.includes('storage') }
  return (
    <div className="stats">
      <Stat
        icon={Database}
        tint="purple"
        title="Storage used"
        value={bytes(used)}
        detail={((100 * used) / capacity).toFixed(2) + '% utilized'}
        progress={used / capacity}
        {...storage}
      />
      <Stat
        icon={HardDrive}
        tint="blue"
        title="Total capacity"
        value={bytes(capacity)}
        detail={bytes(capacity - used) + ' available'}
        {...storage}
      />
      <Stat
        icon={Network}
        tint="teal"
        title="Storage nodes"
        value={nodes}
        detail={shards.toLocaleString('en-US') + ' shards'}
        source={sources.committee}
        stale={stale.includes('committee')}
      />
      <Stat
        icon={Clock3}
        tint="orange"
        title="Current epoch"
        value={'#' + epoch}
        detail={remaining}
        progress={minutes > 0 ? (now - start) / duration : null}
        source={sources.timing}
        stale={stale.includes('timing')}
      />
    </div>
  )
}

export function DataNotice({ board }) {
  if (board.loading || !board.stale.length) return null
  const labels = {
    committee: 'node counts',
    timing: 'epoch timing',
    storage: 'storage',
    rates: 'protocol rates',
    reservations: 'reservations',
  }
  const groups = new Map()
  for (const key of board.stale) {
    const time = board.network.sources[key].time
    groups.set(time, [...(groups.get(time) ?? []), labels[key]])
  }
  return (
    <div className="notice" role="status">
      Showing saved{' '}
      {Array.from(
        groups,
        ([time, names]) => names.join(', ') + ' (' + new Date(time).toLocaleString() + ')',
      ).join(', ')}
      .{' '}
      <button className="link" onClick={board.retry}>
        Retry
      </button>
    </div>
  )
}
