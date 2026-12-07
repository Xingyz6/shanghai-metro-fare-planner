export function pad(n: number): string {
  return String(n).padStart(2, "0")
}

export function parseIso(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split("-").map(Number)
  return { y: y ?? 0, m: m ?? 1, d: d ?? 1 }
}

export function toIso(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`
}

/** Civil date arithmetic in UTC so local timezones cannot shift the day. */
export function addDays(iso: string, days: number): string {
  const { y, m, d } = parseIso(iso)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export function weekday(iso: string): number {
  const { y, m, d } = parseIso(iso)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function compareIso(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function eachDate(start: string, end: string): string[] {
  if (compareIso(start, end) > 0) return []
  const out: string[] = []
  let cursor = start
  while (compareIso(cursor, end) <= 0) {
    out.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return out
}

export function todayIso(now = new Date()): string {
  return toIso(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

export function formatYuanFromFen(fen: number): string {
  const sign = fen < 0 ? "-" : ""
  const abs = Math.abs(fen)
  const yuan = abs / 100
  const text = Number.isInteger(yuan) ? yuan.toFixed(0) : yuan.toFixed(2)
  return `${sign}${text}`
}
