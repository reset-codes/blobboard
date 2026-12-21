export function download(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.download = filename
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function csv(rows) {
  return (
    rows
      .map((row) =>
        row
          .map((value) => {
            let text = String(value ?? '')
            // A label copied from an arbitrary onchain object must remain plain text.
            if (typeof value === 'string' && /^[\s]*[=+@-]/.test(text)) text = "'" + text
            return '"' + text.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n') + '\r\n'
  )
}

export function exportCsv(rows, filename) {
  download(csv(rows), 'text/csv;charset=utf-8', filename + '.csv')
}

export function checkpointURL(cp) {
  return 'https://suiscan.xyz/mainnet/checkpoint/' + cp
}
