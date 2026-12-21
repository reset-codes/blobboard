import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, CalendarPlus, Download, ExternalLink, RefreshCw, Star, X } from 'lucide-react'
import { Badge, Id } from './Shared'
import { bytes, calendar, dateLabel, deadlines, reminderTime, status } from '../utils/renewal'
import { exportCsv, download } from '../utils/export'
import { siteReport } from '../utils/audit'
import { AGGREGATOR, checkContent } from '../utils/walrus'

function ContentCheck({ item }) {
  const [data, setData] = useState(item.kind === 'Content' ? item : null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const check = useRef(null)
  useEffect(() => () => check.current?.abort(), [])
  async function verify() {
    setBusy(true)
    setError(false)
    setData(null)
    const controller = new AbortController()
    check.current = controller
    try {
      const value = await checkContent(item.blobId, controller.signal)
      if (!controller.signal.aborted) setData(value)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="content-check">
      {item.kind === 'Content' && (
        <>
          <div className="row">
            <h3>Walrus blob ID</h3>
            <Id id={item.blobId} />
          </div>
          <p className="muted">
            One content ID can have multiple storage registrations. Inspect a Sui object ID for
            certification, expiry and reminders.
          </p>
        </>
      )}
      <div className="row">
        <button className="link" disabled={busy} onClick={verify}>
          <RefreshCw size={14} className={busy ? 'spin' : ''} />
          {busy ? 'Checking…' : data ? 'Recheck headers' : 'Check retrieval'}
        </button>
        <Id id={AGGREGATOR + item.blobId} label="Copy read URL" />
      </div>
      {data && (
        <p role="status" className={'muted ' + (data.success ? '' : 'notice')}>
          HTTP {data.httpStatus} ·{' '}
          {data.success
            ? 'Aggregator responded' + (data.size != null ? ' · ' + bytes(data.size) : '')
            : 'Unavailable from this aggregator'}{' '}
          · {new Date(data.checked).toLocaleTimeString()}
        </p>
      )}
      {error && (
        <p role="alert" className="notice">
          Couldn’t reach the aggregator. Try again later.
        </p>
      )}
      <p className="footnote">
        Checks response headers from the public Mainnet aggregator. The file contents are never
        downloaded or verified.
      </p>
      {item.kind === 'Content' && <Id id={item.blobId} link />}
    </div>
  )
}

function SiteDetails({ item, board }) {
  const paths = item.groups.flatMap((group) =>
    group.paths.map((path) => [
      path,
      group.blobId,
      group.blob?.id,
      group.blob?.end,
      group.blob?.deletable,
    ]),
  )
  const audit = () =>
    download(
      JSON.stringify(siteReport(item, board.network, Date.now(), { timing: board.timing }), null, 2) +
        '\n',
      'application/json',
      'walrus-site-' + item.id.slice(2, 10) + '.json',
    )
  return (
    <div className="site-details">
      <div className="row">
        <h3>
          {paths.length} paths · {item.groups.filter((group) => group.blob).length}/{item.groups.length}{' '}
          groups verified
        </h3>
        <div className="actions">
          <button
            className="link"
            aria-label="Export site paths CSV"
            title="Export paths as CSV"
            disabled={!paths.length}
            onClick={() =>
              exportCsv(
                [['Path', 'Blob ID', 'Object ID', 'End epoch', 'Deletable'], ...paths],
                'walrus-site-paths',
              )
            }
          >
            <Download size={15} /> CSV
          </button>
          <button
            className="link"
            aria-label="Export site report JSON"
            title="Download site renewal report"
            onClick={audit}
          >
            JSON
          </button>
        </div>
      </div>
      <p className="muted">
        Based on the current owner’s certified blobs. Other copies may have different terms.
      </p>
      {!item.end && (
        <p className="notice">
          Site term unverified.{' '}
          {item.partial
            ? 'The scan was incomplete. Up to 500 fields and 500 owner objects are checked.'
            : 'Some paths do not have a matching storage record.'}
        </p>
      )}
      <div className="groups">
        {item.groups.map((group, i) => (
          <details key={i}>
            <summary>
              {group.quilt ? 'Quilt' : 'Blob'} · {group.paths.length}{' '}
              {group.paths.length === 1 ? 'path' : 'paths'} ·{' '}
              {group.blob ? 'Ends epoch ' + group.blob.end : 'Unverified'}
            </summary>
            {group.blobId && (
              <div>
                Blob ID <Id id={group.blobId} />
              </div>
            )}
            {group.blob && (
              <div>
                Object <Id id={group.blob.id} />
              </div>
            )}
            {group.paths.map((path) => (
              <code key={path}>{path}</code>
            ))}
          </details>
        ))}
      </div>
    </div>
  )
}

function Report({ item, saved, board, save, goOwner }) {
  const { network, now, timing } = board
  const [label, setLabel] = useState(saved?.label ?? '')
  const state = status(item, network, now)
  const expires = timing && state.expires
  const dates = deadlines(item, network, now, timing)
  return (
    <>
      <div className="row">
        <h3>{item.domain || item.name || 'Walrus blob'}</h3>
        <Badge state={state} />
      </div>
      {!timing && (
        <p className="notice">
          Live epoch timing unavailable. Refresh network data to confirm storage expiry.
        </p>
      )}
      <dl>
        {item.kind === 'Blob' && (
          <>
            <dt>Blob ID</dt>
            <dd>
              <Id id={item.blobId} />
            </dd>
            <dt>File size</dt>
            <dd>{bytes(item.size)}</dd>
            <dt>Encoded storage</dt>
            <dd>{bytes(item.stored)}</dd>
            <dt>Certified</dt>
            <dd>{item.certified ? 'Yes' : 'No'}</dd>
            <dt>Start epoch</dt>
            <dd>{item.start}</dd>
          </>
        )}
        {item.owner && (
          <>
            <dt>Owner</dt>
            <dd>
              <button className="link" onClick={() => goOwner(item.owner)}>
                View portfolio <ArrowUpRight size={14} />
              </button>
            </dd>
          </>
        )}
        <dt>{item.kind === 'Site' ? 'Earliest end epoch' : 'End epoch'}</dt>
        <dd>{item.end ?? 'Unknown'}</dd>
        {expires && (
          <>
            <dt>Estimated expiry</dt>
            <dd>{dateLabel(expires)}</dd>
          </>
        )}
        {item.domainEnd > 0 && (
          <>
            <dt>SuiNS name expires</dt>
            <dd>{dateLabel(item.domainEnd)}</dd>
          </>
        )}
      </dl>
      {item.domainEnd > 0 && expires && item.domainEnd < expires && (
        <p className="notice">
          The SuiNS name expires first. Renew it separately to keep the site reachable at this name.
        </p>
      )}
      {item.deletable && (
        <p className="muted">
          The owner can delete {item.kind === 'Blob' ? 'this blob' : 'some resources'} before expiry.
        </p>
      )}
      {item.kind === 'Site' ? <SiteDetails item={item} board={board} /> : <ContentCheck item={item} />}
      <div className="row">
        <a
          className="link"
          href={
            item.kind === 'Site'
              ? 'https://docs.wal.app/docs/sites/getting-started/publishing-your-first-site'
              : 'https://docs.wal.app/docs/walrus-client/managing-blobs'
          }
          target="_blank"
          rel="noreferrer"
        >
          How to renew <ExternalLink size={14} />
        </a>
        <Id id={item.domain || item.id} link />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save(item, label.trim())
        }}
      >
        <label>
          Watchlist label <span>(optional)</span>
          <input
            maxLength={64}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={item.domain || item.name || 'My upload'}
          />
        </label>
        <button className="primary">
          <Star size={16} />
          {saved ? 'Save changes' : 'Add to watchlist'}
        </button>
      </form>
      {dates.length > 0 && (
        <div className="reminders">
          <p className="muted">Calendar reminders · 7 days before expiry or immediately if closer</p>
          <div className="actions">
            {dates.map(({ time, domain }) => {
              const content = calendar({ ...item, label }, time, now, domain)
              return (
                content && (
                  <button
                    key={time + String(domain)}
                    className="secondary"
                    onClick={() =>
                      download(
                        content,
                        'text/calendar;charset=utf-8',
                        (domain ? 'suins-' : 'walrus-') + item.id.slice(2, 10) + '.ics',
                      )
                    }
                  >
                    <CalendarPlus size={15} /> {domain ? 'Name' : 'Storage'} ·{' '}
                    {dateLabel(reminderTime(time, now))}
                  </button>
                )
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

export function Inspector({ result, saved, board, close, open, save, remove, goOwner }) {
  const ref = useRef(null)
  const { id, input, item, error } = result
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-labelledby="inspector-title"
    >
      <div className="dialog-inner">
        <div className="row">
          <h2 id="inspector-title">{item ? item.kind + ' details' : 'Inspect storage'}</h2>
          <button className="icon-btn" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {id && (
          <div className="row">
            <Id id={id} />
            <a
              href={'https://suiscan.xyz/mainnet/object/' + id}
              target="_blank"
              rel="noreferrer"
              className="link"
            >
              Suiscan <ExternalLink size={14} />
            </a>
          </div>
        )}
        {error ? (
          <p role="alert" className="notice">
            {error}
          </p>
        ) : !item ? (
          <p role="status">
            <RefreshCw size={16} className="spin" /> Checking Mainnet…
          </p>
        ) : item.kind === 'Content' ? (
          <ContentCheck item={item} />
        ) : (
          <Report {...{ item, saved, board, save, goOwner }} />
        )}
        {error && (
          <button className="secondary" onClick={() => open(input, result.options)}>
            Retry
          </button>
        )}
        {saved && (
          <button className="remove" onClick={() => remove(id)}>
            Remove from watchlist
          </button>
        )}
      </div>
    </dialog>
  )
}
