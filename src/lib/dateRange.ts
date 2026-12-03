// Date ranges for the Money page. Days are calendar days in Eastern time (the store's time zone).
// A range is inclusive on both ends; null means open (no start or no end). { from: null, to: null } is all time.

export interface DateRange { from: string | null; to: string | null }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const ET = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Calendar day (YYYY-MM-DD) of an instant, in Eastern time. */
export function etDay(d: string | number | Date): string {
  return ET.format(new Date(d))
}

/** Adds n days to a YYYY-MM-DD day. */
export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The last n calendar days, today included. */
export function lastDays(n: number): DateRange {
  const today = etDay(Date.now())
  return { from: addDays(today, -(n - 1)), to: today }
}

export function isDay(s: string | null | undefined): s is string {
  return !!s && DAY_RE.test(s) && !Number.isNaN(Date.parse(s + 'T12:00:00Z'))
}

/**
 * Reads ?from=YYYY-MM-DD&to=YYYY-MM-DD, or ?all=1, or the older ?days=N.
 * With none of them, falls back to defaultDays (null = all time).
 */
export function rangeFromParams(sp: URLSearchParams, defaultDays: number | null): DateRange {
  const from = sp.get('from'), to = sp.get('to')
  if (isDay(from) || isDay(to)) return { from: isDay(from) ? from : null, to: isDay(to) ? to : null }
  if (sp.get('all') === '1') return { from: null, to: null }
  const days = parseInt(sp.get('days') ?? '', 10)
  const n = Number.isFinite(days) && days > 0 ? days : defaultDays
  return n ? lastDays(n) : { from: null, to: null }
}

export function inRange(createdAt: string, r: DateRange): boolean {
  const day = etDay(createdAt)
  return (!r.from || day >= r.from) && (!r.to || day <= r.to)
}

/** Query string for a range: all=1, or from and to. */
export function rangeQuery(r: DateRange): string {
  if (!r.from && !r.to) return 'all=1'
  const q = new URLSearchParams()
  if (r.from) q.set('from', r.from)
  if (r.to) q.set('to', r.to)
  return q.toString()
}

/** The same number of days just before a range, for "vs previous period". Null for all time or no start. */
export function previousRange(r: DateRange): DateRange | null {
  if (!r.from) return null
  const to = r.to ?? etDay(Date.now())
  const len = Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(r.from + 'T12:00:00Z')) / 86400000) + 1
  const prevTo = addDays(r.from, -1)
  return { from: addDays(prevTo, -(len - 1)), to: prevTo }
}

export function rangeLength(r: DateRange): number | null {
  if (!r.from) return null
  const to = r.to ?? etDay(Date.now())
  return Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(r.from + 'T12:00:00Z')) / 86400000) + 1
}
