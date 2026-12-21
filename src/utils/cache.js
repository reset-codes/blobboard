export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('blobboard.' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function store(key, value) {
  try {
    localStorage.setItem('blobboard.' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
