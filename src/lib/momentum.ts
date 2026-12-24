import type { Client } from '@libsql/client'
import { etDay } from './dateRange'
import { computeOrderMargin, loadMarginContext, type MarginOrderRow } from './orderMargin'
import { leftOutReason } from './orderRules'

// The six month trends on Today's focus cards. Same order rules and channels as the Money page.
// "now" is this month so far; "before" is last month over the same days, so the comparison is fair.

export interface Trend { months: { key: string; label: string; value: number }[]; now: number; before: number }
export interface Momentum { sales: Trend; online: Trend; wholesaleJars: Trend }

const SHOWN = 6

export async function momentum(db: Client, nowMs: number): Promise<Momentum> {
  const today = etDay(nowMs)
  const [y, m, d] = today.split('-').map(Number)
  const keys = Array.from({ length: SHOWN }, (_, i) => new Date(Date.UTC(y, m - 1 - (SHOWN - 1 - i), 15)).toISOString().slice(0, 7))
  const label = (k: string) => new Date(`${k}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  const blank = (): Trend => ({ months: keys.map(key => ({ key, label: label(key), value: 0 })), now: 0, before: 0 })
  const out: Momentum = { sales: blank(), online: blank(), wholesaleJars: blank() }

  const ctx = await loadMarginContext(db)
  const rows = (await db.execute({ sql: `SELECT * FROM shopify_orders WHERE created_at >= ?`, args: [`${keys[0]}-01`] })).rows as unknown as
    (MarginOrderRow & { created_at: string; source_name?: string | null; order_name?: string | null; fulfillment_status?: string | null })[]

  const add = (t: Trend, key: string, day: number, value: number) => {
    const month = t.months.find(x => x.key === key)
    if (!month) return
    month.value += value
    if (key === keys[SHOWN - 1]) t.now += value
    if (key === keys[SHOWN - 2] && day <= d) t.before += value
  }
  for (const o of rows) {
    if (leftOutReason(o)) continue
    const when = etDay(new Date(o.created_at).getTime())
    const key = when.slice(0, 7)
    const day = Number(when.slice(8))
    const om = await computeOrderMargin(db, o, ctx)
    add(out.sales, key, day, om.revenue)
    if (om.channel === 'Direct site') {
      if (o.source_name === 'web') add(out.online, key, day, 1)
    } else {
      add(out.wholesaleJars, key, day, om.jars)
    }
  }
  return out
}
