import type { Client } from '@libsql/client'
import { inRange, type DateRange } from './dateRange'
import { computeOrderMargin, loadMarginContext, type MarginOrderRow } from './orderMargin'
import { DIRECT_PER_JAR, WHOLESALE_STEPS } from './givingRates'

// Giving (1 Million Jars) for the Money page. Read only: it scores stored orders.
//
// Rules (Kyle, 2026-12-23; wholesale amount set by Finny and Kyle, decisions.md):
// - Orders placed directly on the site: $1 a jar to the cause the customer chose, which Shopify
//   stores in the order's "1MJ Cause" note attribute. No cause on the order means Food Bank of
//   Central and Eastern NC.
// - Wholesale (Faire and direct wholesale): 25 cents a jar, 50 cents from 2027-01-01 (givingRates.ts).
//   Wholesale buyers cannot choose a cause yet, so the money is split evenly across WHOLESALE_CAUSES.
// - Left out, like the margin summary: refunded or voided, cancelled, test orders and samples.

export { DIRECT_PER_JAR }
export const DEFAULT_CAUSE = 'Food Bank of Central and Eastern NC'
export const CAUSES = [
  'Food Bank of Central and Eastern NC',
  'DonorsChoose',
  'The Green Chair Project',
  'World Central Kitchen',
  'SchermCo Foundation',
]
export const WHOLESALE_CAUSES = CAUSES

const TEST_ORDER_NUMBERS = new Set([1053])
const r2 = (n: number) => Math.round(n * 100) / 100
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
const KNOWN = new Map(CAUSES.map(c => [key(c), c]))

/** Matches what the cart stored ("Donors Choose") to the cause list, or keeps the text as it came. */
export function normalizeCause(raw: string | undefined | null): string | null {
  const t = (raw ?? '').trim()
  if (!t) return null
  return KNOWN.get(key(t)) ?? t
}

export interface CauseRow { cause: string; directJars: number; direct: number; wholesale: number; total: number }

export interface GivingSummary {
  range: DateRange
  rates: { direct: number; wholesaleSteps: { from: string; perJar: number }[] }
  direct: { orders: number; jars: number; amount: number; noCauseOrders: number; noCauseJars: number }
  wholesale: { orders: number; jars: number; amount: number; causes: string[]; shareEach: number; byRate: { perJar: number; jars: number; amount: number }[] }
  total: number
  byCause: CauseRow[]
}

export async function givingSummary(db: Client, range: DateRange): Promise<GivingSummary> {
  const ctx = await loadMarginContext(db)
  const rows = (await db.execute({ sql: `SELECT * FROM shopify_orders ORDER BY created_at DESC`, args: [] })).rows as unknown as (MarginOrderRow & { created_at: string; order_name?: string | null; fulfillment_status?: string | null })[]

  const direct = { orders: 0, jars: 0, noCauseOrders: 0, noCauseJars: 0 }
  const wholesale = { orders: 0, jars: 0, amount: 0 }
  const wholesaleByRate = new Map<number, number>()
  const directByCause = new Map<string, number>()
  for (const o of rows) {
    if (!inRange(o.created_at, range)) continue
    const name = o.order_name || `#${o.order_number}`
    const status = String(o.financial_status ?? '').toLowerCase()
    let attrs: { name: string; value: string }[] = []
    try { attrs = o.note_attributes ? JSON.parse(o.note_attributes) : [] } catch { /* empty */ }
    const store = attrs.find(a => a.name === 'Store name')?.value ?? ''
    if (TEST_ORDER_NUMBERS.has(Number(o.order_number)) || /test/i.test(name) || /faire test store/i.test(store)) continue
    if (status === 'refunded' || status === 'voided') continue
    if (String(o.fulfillment_status ?? '') === 'restocked') continue

    const m = await computeOrderMargin(db, o, ctx)
    if (m.tags.includes('samples') || m.jars <= 0) continue
    if (m.channel === 'Direct site') {
      const cause = normalizeCause(attrs.find(a => a.name.toLowerCase() === '1mj cause')?.value)
      direct.orders++
      direct.jars += m.jars
      if (!cause) { direct.noCauseOrders++; direct.noCauseJars += m.jars }
      const to = cause ?? DEFAULT_CAUSE
      directByCause.set(to, (directByCause.get(to) ?? 0) + m.jars)
    } else {
      wholesale.orders++
      wholesale.jars += m.jars
      wholesale.amount += m.giving
      wholesaleByRate.set(m.givingPerJar, (wholesaleByRate.get(m.givingPerJar) ?? 0) + m.jars)
    }
  }

  const wholesaleAmount = wholesale.amount
  const shareEach = WHOLESALE_CAUSES.length ? wholesaleAmount / WHOLESALE_CAUSES.length : 0
  const causeNames = [...new Set([...CAUSES, ...directByCause.keys()])]
  const byCause: CauseRow[] = causeNames.map(cause => {
    const directJars = directByCause.get(cause) ?? 0
    const d = directJars * DIRECT_PER_JAR
    const w = WHOLESALE_CAUSES.includes(cause) ? shareEach : 0
    return { cause, directJars, direct: r2(d), wholesale: r2(w), total: r2(d + w) }
  }).sort((a, b) => b.total - a.total || a.cause.localeCompare(b.cause))

  const directAmount = direct.jars * DIRECT_PER_JAR
  return {
    range,
    rates: { direct: DIRECT_PER_JAR, wholesaleSteps: WHOLESALE_STEPS },
    direct: { ...direct, amount: r2(directAmount) },
    wholesale: {
      orders: wholesale.orders, jars: wholesale.jars, amount: r2(wholesaleAmount), causes: WHOLESALE_CAUSES, shareEach: r2(shareEach),
      byRate: [...wholesaleByRate.entries()].sort((a, b) => a[0] - b[0]).map(([perJar, jars]) => ({ perJar, jars, amount: r2(jars * perJar) })),
    },
    total: r2(directAmount + wholesaleAmount),
    byCause,
  }
}
