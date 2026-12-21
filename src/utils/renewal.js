export const DAY = 86400000
export const shortId = (id) => id.slice(0, 8) + '…' + id.slice(-6)
export const dateLabel = (time, timeZone) =>
  new Date(time).toLocaleDateString('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
export const bytes = (n) => {
  const unit = Math.min(5, Math.max(0, Math.floor(Math.log10(n || 1) / 3)))
  return (
    (n / 1000 ** unit).toLocaleString('en-US', { maximumFractionDigits: 2 }) +
    ' ' +
    ['B', 'KB', 'MB', 'GB', 'TB', 'PB'][unit]
  )
}

export function status(item, network, now) {
  const { epoch, start, duration } = network
  const expires = item.end && epoch && start && duration ? start + (item.end - epoch) * duration : null
  if (item.error) return { text: 'Check failed' }
  if (item.certified === false) return { text: 'Uncertified', tone: 'warn' }
  if (!item.end) return { text: 'Unverified', tone: 'warn' }
  if (!epoch || (start && duration && now >= start + duration)) return { text: 'Epoch unknown' }
  if (item.end <= epoch) return { text: 'Expired', tone: 'error' }
  if (item.end === epoch + 1 || (expires && expires - now <= 14 * DAY)) {
    return { text: 'Renew soon', tone: 'warn', expires }
  }
  return { text: item.kind === 'Site' ? 'Covered' : 'Certified', tone: 'good', expires }
}

// The storage certificate and the public name have independent lifetimes.
export function watchStatus(item, network, now) {
  const storage = status(item, network, now)
  if (!item.domain) return storage
  if (item.domainEnd && item.domainEnd <= now) return { text: 'Name expired', tone: 'error' }
  if (item.domainChanged) return { text: 'Name moved', tone: 'warn' }
  if (item.error || storage.text === 'Expired') return storage
  if (item.domainEnd && item.domainEnd - now <= 14 * DAY) return { text: 'Renew name', tone: 'warn' }
  if (item.nameError) return { text: 'Check name', tone: 'warn' }
  return storage
}

function stamp(time) {
  return new Date(time).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
}

export function reminderTime(expires, now) {
  return Math.max(now + 60000, expires - 7 * DAY)
}

export function calendar(item, expires, now, domain = false) {
  if (!Number.isFinite(expires) || !Number.isFinite(now)) return null
  const at = reminderTime(expires, now)
  if (at >= expires) return null
  const name = ((domain && item.domain) || item.label || item.domain || item.name || shortId(item.id))
    .replace(/\\/g, '\\\\')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[,;]/g, '\\$&')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Blobboard//Walrus//EN',
    'BEGIN:VEVENT',
    'UID:' + item.id + '-' + (domain ? 'suins-' + item.domain : item.end) + '@blobboard',
    'DTSTAMP:' + stamp(now),
    'DTSTART:' + stamp(at),
    'DTEND:' + stamp(at + 900000),
    (domain ? 'SUMMARY:Renew SuiNS name ' : 'SUMMARY:Renew Walrus storage for ') + name,
    domain
      ? 'DESCRIPTION:Review the SuiNS name before ' + stamp(expires) + '. Object ' + item.id
      : 'DESCRIPTION:Check before Walrus epoch ' +
        item.end +
        ' (estimated ' +
        stamp(expires) +
        '). Object ' +
        item.id,
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    domain ? 'DESCRIPTION:Review SuiNS renewal' : 'DESCRIPTION:Review Walrus storage',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
  // Fold UTF-8 content lines without splitting a character.
  return lines
    .map((line) => {
      let length = 0
      const encoder = new TextEncoder()
      return Array.from(line, (char) => {
        const size = encoder.encode(char).length
        length += size
        if (length <= 75) return char
        length = size + 1
        return '\r\n ' + char
      }).join('')
    })
    .join('\r\n')
}

export function deadlines(item, network, now, timing = true) {
  if (item.error) return []
  const entries = []
  const expires = status(item, network, now).expires
  if (timing && expires > now) entries.push({ time: expires, domain: false })
  if (item.domain && !item.domainChanged && !item.nameError && item.domainEnd > now)
    entries.push({ time: item.domainEnd, domain: true })
  return entries.sort((a, b) => a.time - b.time)
}

export function calendarBundle(items, network, now, timing = true) {
  const events = items
    .flatMap((item) =>
      deadlines(item, network, now, timing).map(
        ({ time, domain }) =>
          calendar(item, time, now, domain)?.match(
            /BEGIN:VEVENT\r\n[\s\S]*?\r\nEND:VEVENT(?=\r\nEND:VCALENDAR)/,
          )?.[0],
      ),
    )
    .filter(Boolean)
  return events.length
    ? [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Blobboard//Walrus//EN',
        ...events,
        'END:VCALENDAR',
        '',
      ].join('\r\n')
    : null
}
