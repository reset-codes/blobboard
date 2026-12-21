import { useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { backup, parseBackup } from '../utils/backup'
import { download } from '../utils/export'

export function Backup({ watch }) {
  const [staged, setStaged] = useState(null)
  const [error, setError] = useState('')
  const pick = useRef(null)
  const known = new Set(watch.items.map((item) => item.id))
  const fresh = staged?.filter((item) => !known.has(item.id)) ?? []
  async function preview(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    setStaged(null)
    setError('')
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a backup smaller than 2 MB.')
      setStaged(parseBackup(await file.text()))
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <details className="backup">
      <summary>Move your watchlist</summary>
      <p className="muted">
        Back up IDs, names and labels to move between browsers or site URLs. Keep the file private.
      </p>
      <div className="actions">
        <button
          className="secondary"
          disabled={!watch.items.length}
          onClick={() => download(backup(watch.items), 'application/json', 'blobboard-watchlist.json')}
        >
          <Download size={15} />
          Back up JSON
        </button>
        <input type="file" accept="application/json,.json" ref={pick} onChange={preview} hidden />
        <button className="secondary" onClick={() => pick.current.click()}>
          <Upload size={15} />
          Restore file
        </button>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {staged && (
        <div className="notice">
          <p>
            {fresh.length} new · {staged.length - fresh.length} already saved. Existing labels stay
            unchanged.{' '}
            {fresh.length
              ? 'Adding items sends their public IDs and names to Sui for verification.'
              : ''}
          </p>
          <div className="actions">
            {!!fresh.length && (
              <button
                className="primary"
                onClick={() => {
                  watch.restore(fresh)
                  setStaged(null)
                }}
              >
                Add and verify ({fresh.length})
              </button>
            )}
            <button className="secondary" onClick={() => setStaged(null)}>
              {fresh.length ? 'Cancel' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </details>
  )
}
