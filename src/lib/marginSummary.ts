import type { Client } from '@libsql/client'
import { inRange, type DateRange } from './dateRange'
import { computeOrderMargin, loadMarginContext, type Channel, type MarginOrderRow } from './orderMargin'

// Margin per order summary for the Money page (A16 step 2; margin now includes 1 Million Jars giving, 2026-12-23; spec in wdp-c-suite
// ops/plans/margin-per-order.md section 6). Read only: it scores stored orders.
//
// Left out of totals, and listed so nothing disappears silently:
// - refunded or voided orders, and cancelled (restocked) orders
// - test orders (Faire's test store, and order 1053, a test order per the plan)
// - samples ($0 orders): shown on their own as a marketing cost

export interface MarginOrderRowOut {
  orderNumber: number
  shopifyId: string
  name: string
  date: string
  channel: Channel
  jars: number
  revenue: number
  productCost: number
  fees: number
  giving: number
  margin: number
  marginPct: number | null
  shipping: number
  labelSource: string
  marginAfter: number
  marginAfterPct: number | null
  estimate: boolean
  tags: string[]
}

export interface ChannelTotal { channel: Channel; orders: number; jars: number; revenue: number; margin: number; marginPct: number | null; shipping: number; marginAfter: number; marginAfterPct: number | null }
export interface WeekPoint { weekStart: string; orders: number; jars: number; revenue: number; margin: number; marginPct: number | null; shipping: number; marginAfter: number; marginAfterPct: number | null }

export interface MarginSummary {
  range: DateRange
  totals: { orders: number; jars: number; revenue: number; productCost: number; fees: number; giving: number; margin: number; marginPct: number | null; perJar: number | null; shipping: number; labelCost: number; marginAfter: number; marginAfterPct: number | null; perJarAfter: number | null }
  byChannel: ChannelTotal[]
  weeks: WeekPoint[]
  orders: MarginOrderRowOut[]
  samples: { orders: number; jars: number; cost: number }
  excluded: { name: string; reason: string }[]
  estimates: number
}

const TEST_ORDER_NUMBERS = new Set([1053])
const r2 = (n: number) => Math.round(n * 100) / 100
const CHANNEL_ORDER: Channel[] = ['Direct site', 'Faire marketplace', 'Faire referred', 'Faire', 'Direct wholesale']

/** Monday of the order's week, in Eastern time, as YYYY-MM-DD. */
function weekStartET(iso: string) {
  const d = new Date(iso)
  const et = new Date(d.toLocaleString('en-US', { timeZone: 'America/New_York' }))
  const dow = (et.getDay() + 6) % 7 // Monday = 0
  et.setDate(et.getDate() - dow)
  return `${et.getFullYear()}-${String(et.getMonth() + 1).padStart(2, '0')}-${String(et.getDate()).padStart(2, '0')}`
}

export async function marginSummary(db: Client, range: DateRange): Promise<MarginSummary> {
  const ctx = await loadMarginContext(db)
  const rows = (await db.execute({ sql: `SELECT * FROM shopify_orders ORDER BY created_at DESC`, args: [] })).rows as unknown as (MarginOrderRow & { created_at: string; order_name?: string | null; fulfillment_status?: string | null })[]

  const out: MarginOrderRowOut[] = []
  const excluded: { name: string; reason: string }[] = []
  const samples = { orders: 0, jars: 0, cost: 0 }
  let labelOnSamples = 0
  let labelTotal = 0
  for (const o of rows) {
    if (!inRange(o.created_at, range)) continue
    const name = o.order_name || `#${o.order_number}`
    const status = String(o.financial_status ?? '').toLowerCase()
    let attrs: { name: string; value: string }[] = []
    try { attrs = o.note_attributes ? JSON.parse(o.note_attributes) : [] } catch { /* empty */ }
    const store = attrs.find(a => a.name === 'Store name')?.value ?? ''
    if (TEST_ORDER_NUMBERS.has(Number(o.order_number)) || /test/i.test(name) || /faire test store/i.test(store)) { excluded.push({ name, reason: 'test order' }); continue }
    if (status === 'refunded' || status === 'voided') { excluded.push({ name, reason: status }); continue }
    if (String(o.fulfillment_status ?? '') === 'restocked') { excluded.push({ name, reason: 'cancelled' }); continue }

    const m = await computeOrderMargin(db, o, ctx)
    if (m.tags.includes('samples')) { labelOnSamples += m.labelCost; samples.orders++; samples.jars += m.jars; samples.cost += m.productCost; continue }
    const fees = m.fees.reduce((s, f) => s + f.amount, 0)
    labelTotal += m.labelCost
    out.push({
      orderNumber: Number(o.order_number), shopifyId: String((o as unknown as { shopify_id: string }).shopify_id), name, date: o.created_at, channel: m.channel, jars: m.jars,
      revenue: m.revenue, productCost: m.productCost, fees: r2(fees), giving: m.giving, margin: m.margin, marginPct: m.marginPct,
      shipping: m.shipping, labelSource: m.labelSource, marginAfter: m.marginAfter, marginAfterPct: m.marginAfterPct,
      estimate: m.fees.some(f => f.source === 'estimate'), tags: m.tags,
    })
  }

  const sum = (list: MarginOrderRowOut[], k: 'jars' | 'revenue' | 'productCost' | 'fees' | 'giving' | 'margin' | 'shipping' | 'marginAfter') => list.reduce((s, x) => s + x[k], 0)
  const totalRevenue = sum(out, 'revenue')
  const totalMargin = sum(out, 'margin')
  const totalJars = sum(out, 'jars')
  const totalAfter = sum(out, 'marginAfter')

  const byChannel: ChannelTotal[] = CHANNEL_ORDER.map(ch => {
    const list = out.filter(x => x.channel === ch)
    const rev = sum(list, 'revenue'), mar = sum(list, 'margin'), aft = sum(list, 'marginAfter')
    return { channel: ch, orders: list.length, jars: sum(list, 'jars'), revenue: r2(rev), margin: r2(mar), marginPct: rev > 0 ? mar / rev : null, shipping: r2(sum(list, 'shipping')), marginAfter: r2(aft), marginAfterPct: rev > 0 ? aft / rev : null }
  }).filter(c => c.orders > 0)

  const weekMap = new Map<string, MarginOrderRowOut[]>()
  for (const x of out) { const k = weekStartET(x.date); if (!weekMap.has(k)) weekMap.set(k, []); weekMap.get(k)!.push(x) }
  // Fill empty weeks so the trend shows gaps as zero, not missing time.
  const keys = [...weekMap.keys()].sort()
  const weeks: WeekPoint[] = []
  if (keys.length) {
    const d = new Date(keys[0] + 'T12:00:00Z')
    const end = new Date(keys[keys.length - 1] + 'T12:00:00Z')
    while (d <= end) {
      const k = d.toISOString().slice(0, 10)
      const list = weekMap.get(k) ?? []
      const rev = sum(list, 'revenue'), mar = sum(list, 'margin'), aft = sum(list, 'marginAfter')
      weeks.push({ weekStart: k, orders: list.length, jars: sum(list, 'jars'), revenue: r2(rev), margin: r2(mar), marginPct: rev > 0 ? mar / rev : null, shipping: r2(sum(list, 'shipping')), marginAfter: r2(aft), marginAfterPct: rev > 0 ? aft / rev : null })
      d.setUTCDate(d.getUTCDate() + 7)
    }
  }

  return {
    range,
    totals: {
      orders: out.length, jars: totalJars, revenue: r2(totalRevenue), productCost: r2(sum(out, 'productCost')), fees: r2(sum(out, 'fees')), giving: r2(sum(out, 'giving')),
      margin: r2(totalMargin), marginPct: totalRevenue > 0 ? totalMargin / totalRevenue : null, perJar: totalJars > 0 ? r2(totalMargin / totalJars) : null,
      shipping: r2(sum(out, 'shipping')), labelCost: r2(labelTotal), marginAfter: r2(totalAfter),
      marginAfterPct: totalRevenue > 0 ? totalAfter / totalRevenue : null, perJarAfter: totalJars > 0 ? r2(totalAfter / totalJars) : null,
    },
    byChannel,
    weeks,
    orders: out,
    samples: { orders: samples.orders, jars: samples.jars, cost: r2(samples.cost + labelOnSamples) },
    excluded,
    estimates: out.filter(x => x.estimate).length,
  }
}
