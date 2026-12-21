import { Download, ExternalLink } from 'lucide-react'
import { epochObservations } from '../utils/history'
import { bytes, dateLabel } from '../utils/renewal'
import { exportCsv, checkpointURL } from '../utils/export'

function delta(n) {
  return n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + bytes(Math.abs(n))
}

function Sample({ point }) {
  return (
    <a
      className="link"
      href={checkpointURL(point.checkpoint)}
      target="_blank"
      rel="noreferrer"
      title={new Date(point.time).toISOString() + ' · ' + point.used.toLocaleString('en-US') + ' bytes'}
    >
      {bytes(point.used)} <ExternalLink size={12} />
    </a>
  )
}

export function Epochs({ history }) {
  const rows = epochObservations(history)
  const download = () =>
    exportCsv(
      [
        [
          'Epoch',
          'First checkpoint',
          'First reading (UTC)',
          'First reserved bytes',
          'Last checkpoint',
          'Last reading (UTC)',
          'Last reserved bytes',
          'Change across boundary (bytes)',
          'Change within epoch (bytes)',
          'Samples',
        ],
        ...rows.map(({ epoch, first, last, within, boundary, count }) => [
          epoch,
          first.checkpoint,
          new Date(first.time).toISOString(),
          first.used,
          last.checkpoint,
          new Date(last.time).toISOString(),
          last.used,
          boundary,
          within,
          count,
        ]),
      ],
      'walrus-epochs',
    )
  return (
    <section className="panel table-panel">
      <div className="row">
        <h2>Storage by epoch</h2>
        <button
          className="icon-btn"
          title="Export epoch readings"
          aria-label="Export epoch readings"
          onClick={download}
        >
          <Download size={16} />
        </button>
      </div>
      <p className="muted">
        Compare the first and last available checkpoints for each epoch. Select a reading to see its
        source.
      </p>
      <div className="table-scroll">
        <table className="epoch-table">
          <thead>
            <tr>
              <th>Epoch</th>
              <th>Observed dates · UTC</th>
              <th>First reading</th>
              <th>Last reading</th>
              <th>At transition</th>
              <th>Within epoch</th>
              <th>Samples</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ epoch, first, last, within, boundary, count }) => (
              <tr key={epoch}>
                <td>
                  <strong>#{epoch}</strong>
                </td>
                <td>
                  {dateLabel(first.time, 'UTC').split(',')[0]} –{' '}
                  {dateLabel(last.time, 'UTC').split(',')[0]}
                </td>
                <td data-label="First">
                  <Sample point={first} />
                </td>
                <td data-label="Last">
                  <Sample point={last} />
                </td>
                <td data-label="At transition">{delta(boundary)}</td>
                <td data-label="Within epoch">{delta(within)}</td>
                <td data-label="Samples">{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="footnote">
        At transition compares the prior epoch’s last reading with this epoch’s first, up to 48 hours
        apart. Changes reflect net reservations. The newest and oldest epochs may be partial.
      </p>
    </section>
  )
}
