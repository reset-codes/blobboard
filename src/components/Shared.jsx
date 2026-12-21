import { useState } from 'react'
import { Check, Copy, Link2 } from 'lucide-react'
import { shortId } from '../utils/renewal'

export function Badge({ state }) {
  return <span className={'badge ' + (state.tone || '')}>{state.text}</span>
}

export function Id({ id, link, label }) {
  const [copied, setCopied] = useState(false)
  const value = link ? new URL('#inspect/' + encodeURIComponent(id), location.href).href : id
  const text = copied ? 'Copied' : (label ?? (link ? 'Copy report link' : shortId(id)))
  return (
    <button
      type="button"
      className="copy"
      title={value}
      aria-label={link || label || copied ? text : 'Copy ' + text + ' · ' + id}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        } catch {
          window.prompt(link ? 'Copy report link' : 'Copy this ID', value)
        }
      }}
    >
      {text}
      {copied ? <Check size={14} /> : link ? <Link2 size={14} /> : <Copy size={14} />}
    </button>
  )
}
