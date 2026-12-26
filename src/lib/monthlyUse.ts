import type { Client } from '@libsql/client'
import { expandJars, loadMarginContext } from './orderMargin'
import { leftOutReason, type OrderRulesRow } from './orderRules'

const DAYS = 60

/**
 * Jars per product in an average 30 days, from the last 60 days of orders. Samples and refunded orders count,
 * because those jars used up spice. Test and cancelled orders do not.
 */
export async function monthlyJars(db: Client, nowMs: number = Date.now()): Promise<Record<string, number>> {
  const ctx = await loadMarginContext(db)
  const since = new Date(nowMs - DAYS * 86400 * 1000).toISOString().slice(0, 10)
  const rows = (await db.execute({ sql: `SELECT * FROM shopify_orders WHERE created_at >= ?`, args: [since] })).rows as unknown as (OrderRulesRow & { line_items: string })[]
  const jars: Record<string, number> = {}
  for (const o of rows) {
    const out = leftOutReason(o)
    if (out === 'test' || out === 'cancelled') continue
    let items: Parameters<typeof expandJars>[1] = []
    try { items = JSON.parse(o.line_items) } catch { continue }
    for (const [sid, n] of Object.entries(expandJars(ctx, items))) jars[sid] = (jars[sid] ?? 0) + n * (30 / DAYS)
  }
  return jars
}
