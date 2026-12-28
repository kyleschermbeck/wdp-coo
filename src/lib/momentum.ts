import type { Client } from '@libsql/client'
import { etDay } from './dateRange'
import { computeOrderMargin, expandJars, loadMarginContext, type MarginOrderRow } from './orderMargin'
import { leftOutReason } from './orderRules'

// The six month trends on Today's focus cards, and what sits behind each bar. Same order rules and channels as the
// Money page. "now" is this month so far; "before" is last month over the same days, so the comparison is fair.

export interface Slice { name: string; value: number }
export interface OrderLine { num: number; ref: string; buyer: string; day: string; value: number; jars: number; channel: string }
export interface MonthDetail {
  orders: number
  revenue: number
  jars: number
  weeks: Slice[]       // the card's measure, by week of the month
  channels: Slice[]    // the card's measure, by where it was ordered
  blends: Slice[]      // jars
  buyers: Slice[]      // the card's measure, by shop or customer
  newBuyers: number    // first order ever landed in this month
  returning: number
  list: OrderLine[]    // newest first
}
export interface Month { key: string; label: string; value: number; detail: MonthDetail }
export interface Trend { months: Month[]; now: number; before: number }
export interface Momentum { sales: Trend; online: Trend; wholesaleJars: Trend }

const SHOWN = 6
const WEEKS = ['1–7', '8–14', '15–21', '22–28', '29+']

type Row = MarginOrderRow & { created_at: string; order_name?: string | null; fulfillment_status?: string | null }

function bump(list: Slice[], name: string, value: number) {
  const hit = list.find(x => x.name === name)
  if (hit) hit.value += value
  else list.push({ name, value })
}

export async function momentum(db: Client, nowMs: number): Promise<Momentum> {
  const today = etDay(nowMs)
  const [y, m, d] = today.split('-').map(Number)
  const keys = Array.from({ length: SHOWN }, (_, i) => new Date(Date.UTC(y, m - 1 - (SHOWN - 1 - i), 15)).toISOString().slice(0, 7))
  const label = (k: string) => new Date(`${k}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  const emptyDetail = (): MonthDetail => ({ orders: 0, revenue: 0, jars: 0, weeks: WEEKS.map(name => ({ name, value: 0 })), channels: [], blends: [], buyers: [], newBuyers: 0, returning: 0, list: [] })
  const blank = (): Trend => ({ months: keys.map(key => ({ key, label: label(key), value: 0, detail: emptyDetail() })), now: 0, before: 0 })
  const out: Momentum = { sales: blank(), online: blank(), wholesaleJars: blank() }

  const ctx = await loadMarginContext(db)
  // Every order, oldest first: the older ones only say whether a buyer is new.
  const rows = (await db.execute({ sql: `SELECT * FROM shopify_orders ORDER BY created_at`, args: [] })).rows as unknown as Row[]
  const titles = new Map((await db.execute(`SELECT shopify_id, title FROM shopify_products`)).rows.map(r => [String(r.shopify_id), String(r.title)]))
  const people = new Map((await db.execute(`SELECT lower(email) AS email, first_name, last_name FROM shopify_customers WHERE email IS NOT NULL`)).rows
    .map(r => [String(r.email), [r.first_name, r.last_name].filter(Boolean).join(' ')]))

  const buyerOf = (o: Row) => {
    let attrs: { name: string; value: string }[] = []
    try { attrs = o.note_attributes ? JSON.parse(o.note_attributes) : [] } catch { /* empty */ }
    const store = attrs.find(a => a.name === 'Store name')?.value
    const email = o.email?.toLowerCase() ?? ''
    const name = store || people.get(email) || (email ? email.split('@')[0] : 'Guest')
    return { name, id: (store || email || `order ${o.order_number}`).toLowerCase() }
  }

  const firstMonth = new Map<string, string>() // measure and buyer -> month of their first order
  const counted = new Set<string>()            // measure, month and buyer already counted as new or returning

  for (const o of rows) {
    if (leftOutReason(o)) continue
    const when = etDay(new Date(o.created_at).getTime())
    const key = when.slice(0, 7)
    const day = Number(when.slice(8))
    const who = buyerOf(o)
    const om = await computeOrderMargin(db, o, ctx)
    let items: Parameters<typeof expandJars>[1] = []
    try { items = JSON.parse(o.line_items) } catch { /* empty */ }
    const blends = Object.entries(expandJars(ctx, items))

    const add = (measure: keyof Momentum, value: number) => {
      const first = `${measure}|${who.id}`
      if (!firstMonth.has(first)) firstMonth.set(first, key)
      const t = out[measure]
      const month = t.months.find(x => x.key === key)
      if (!month) return
      month.value += value
      if (key === keys[SHOWN - 1]) t.now += value
      if (key === keys[SHOWN - 2] && day <= d) t.before += value

      const x = month.detail
      x.orders += 1
      x.revenue += om.revenue
      x.jars += om.jars
      x.weeks[Math.min(4, Math.floor((day - 1) / 7))].value += value
      bump(x.channels, om.channel, value)
      bump(x.buyers, who.name, value)
      for (const [sid, n] of blends) bump(x.blends, titles.get(sid) ?? 'Other', n)
      const once = `${measure}|${key}|${who.id}`
      if (!counted.has(once)) {
        counted.add(once)
        if (firstMonth.get(first) === key) x.newBuyers += 1
        else x.returning += 1
      }
      x.list.push({ num: o.order_number, ref: o.order_name || `#${o.order_number}`, buyer: who.name, day: when, value: om.revenue, jars: om.jars, channel: om.channel })
    }

    add('sales', om.revenue)
    if (om.channel === 'Direct site') {
      if (o.source_name === 'web') add('online', 1)
    } else {
      add('wholesaleJars', om.jars)
    }
  }

  const top = (list: Slice[], n: number) => list.sort((a, b) => b.value - a.value).slice(0, n)
  for (const t of Object.values(out) as Trend[]) {
    for (const { detail: x } of t.months) {
      x.channels = top(x.channels, 6)
      x.blends = top(x.blends, 5)
      x.buyers = top(x.buyers, 5)
      x.list = x.list.reverse().slice(0, 25)
    }
  }
  return out
}
