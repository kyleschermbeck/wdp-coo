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

export function amazonCode(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(fullUrl(url))
    if (u.hostname !== 'amazon.com' && !u.hostname.endsWith('.amazon.com')) return null
    return u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/)?.[1] ?? null
  } catch { return null }
}

/** Amazon's add-to-cart address. Amazon shows the item and asks before it goes in the cart; nothing is bought. */
export function amazonCartUrl(url: string | null | undefined, quantity: number): string | null {
  const code = amazonCode(url)
  if (!code) return null
  return `https://www.amazon.com/gp/aws/cart/add.html?ASIN.1=${code}&Quantity.1=${Math.max(1, Math.ceil(quantity))}`
}

export function storeName(url: string): string {
  try { return new URL(fullUrl(url)).hostname.replace(/^www\./, '') } catch { return 'the store' }
}
