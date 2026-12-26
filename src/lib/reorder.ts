// What to reorder, and the links to do it. Used on the Supplies tab. No database here.

export interface ReorderInput {
  needed: number   // for open orders
  onHand: number
  onOrder: number  // already ordered and not yet delivered
  monthly: number  // used in an average 30 days
  packSize: number // how much one container or case holds, in the same unit
  minStock: number // the level the table calls "Low" below
}

/** Whole packs that cover open orders plus a month of normal use (never less than the Low level). */
export function suggestPacks(i: ReorderInput): number {
  if (!(i.packSize > 0)) return 0
  const target = i.needed + Math.max(i.monthly, i.minStock)
  const short = target - i.onHand - i.onOrder
  return short > 0.0001 ? Math.ceil(short / i.packSize - 0.0001) : 0
}

/** Some saved links have no https:// in front, which makes the browser treat them as a page inside this app. */
export function fullUrl(url: string): string {
  const u = url.trim()
  return /^https?:\/\//i.test(u) ? u : `https://${u.replace(/^\/+/, '')}`
}

export function storeName(url: string): string {
  try { return new URL(fullUrl(url)).hostname.replace(/^www\./, '') } catch { return 'the store' }
}
