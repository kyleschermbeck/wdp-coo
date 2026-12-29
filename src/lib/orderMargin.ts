import type { Client } from '@libsql/client'
import type { ShipLineItem } from './shipCatchup'
import { givingForOrder } from './givingRates'

// Margin per order (A16), using the definition Kyle approved on 2026-12-01
// (wdp-c-suite ops/plans/margin-per-order.md):
//   margin before shipping = revenue after discounts - product cost - fees - 1 Million Jars giving
//   margin after shipping  = margin before shipping + shipping the customer paid - label cost
// Giving (Kyle, 2026-12-23): $1 a jar on direct-site orders, and a wholesale amount a jar on Faire and
// direct wholesale orders (25 cents, then 50 cents from 2027-01-01). See givingRates.ts. Samples and
// refunded orders give nothing.
// Revenue excludes tax and shipping. Costs are today's cost per jar.
// Label cost: what the Shopify label cost, read from the order timeline (labelCosts.ts). Until a
// label is recorded it is estimated from the shipping price quoted at checkout. $0 when the order was delivered in person or picked up (the
// shipping discounts below), on Faire orders (Faire or the retailer pays), and when the order
// has no shipping line.
// Surcharge (Kyle, 2026-12-28): the checkout shipping price carries a 20% surcharge to help pay for
// boxes and packing, so the estimate is the quote divided by 1.2.
// Custom order lines (typed in by hand, so Shopify links no product) are matched to a product by
// name, ignoring a trailing note such as "(Wholesale)".

export type Channel = 'Direct site' | 'Faire marketplace' | 'Faire referred' | 'Faire' | 'Direct wholesale'

export type LabelSource = 'actual' | 'quote' | 'hand-delivered' | 'faire' | 'no shipping' | 'not synced'

// Shipping discounts that mean no label was bought (Kyle, 2026-12-02).
export const HAND_DELIVERED_DISCOUNTS = ['FRIENDS&FAMILYSHIPPING', 'PARTYPEOPLE', 'INPERSONPICKUP']

export const SHIPPING_SURCHARGE = 0.20

export interface MarginFee { label: string; amount: number; source: 'faire' | 'estimate' | 'override' }
export interface MarginCostLine { title: string; jars: number; costEach: number | null }
export interface OrderMargin {
  channel: Channel
  revenue: number
  productCost: number
  costLines: MarginCostLine[]
  fees: MarginFee[]
  giving: number                 // 1 Million Jars giving on this order, already taken out of the margin
  givingPerJar: number           // what each jar gives: $1 direct, the wholesale rate for wholesale
  margin: number
  marginPct: number | null
  perJar: number | null
  jars: number
  shippingPaid: number
  shippingQuote: number
  labelCost: number
  labelSource: LabelSource
  shipping: number               // shipping paid minus label cost; usually 0, negative when WDP paid the label
  marginAfter: number            // margin after shipping
  marginAfterPct: number | null
  perJarAfter: number | null
  missingCost: string[]
  tags: string[]      // 'samples', 'refunded', 'fees not synced yet'
  notes: string[]
  referred: boolean   // Kyle marked this Faire order as referred by WDP (0% commission)
}

// Orders Kyle corrected in the app. Faire sometimes waives the commission after the order
// (a retailer WDP referred), but Shopify keeps the original 15% in the order details.
export async function ensureOverrideTable(db: Client) {
  await db.execute({ sql: `CREATE TABLE IF NOT EXISTS order_margin_overrides (
    order_number INTEGER PRIMARY KEY,
    faire_referred INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`, args: [] })
}

// Placeholder card rate until Kyle confirms the Shopify Payments rate (plan section 5).
export const CARD_RATE = 0.029
export const CARD_FIXED = 0.30

export interface MarginOrderRow {
  order_number: number
  email?: string | null
  subtotal_price: number
  total_price: number
  total_tax: number
  financial_status?: string | null
  discount_codes?: string | null
  line_items: string
  note_attributes?: string | null
  created_at?: string | null      // sets the wholesale giving rate (it steps up on 2027-01-01)
  source_name?: string | null
  tags?: string | null
  payment_gateways?: string | null
  current_subtotal_price?: number | null
  current_total_price?: number | null
  total_shipping?: number | null       // shipping quoted at checkout, before shipping discounts
  shipping_discounts?: string | null   // JSON list of shipping discount names, from the sync
}

const money = (s: string | undefined) => {
  const m = (s ?? '').match(/\$\s?([0-9][0-9,]*\.?[0-9]*)/)
  return m ? parseFloat(m[1].replace(/,/g, '')) : null
}
const r2 = (n: number) => Math.round(n * 100) / 100

/** A product name with any trailing "(...)" note, case and punctuation removed. */
export const nameKey = (title: string) => title.replace(/\s*\([^)]*\)\s*$/, '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** The product a line sold: its Shopify link, or else the product with the same name. */
export function lineProductId(nameToId: Record<string, string>, item: { product_id?: string | number | null; title?: string | null }): string {
  return item.product_id ? String(item.product_id) : nameToId[nameKey(item.title ?? '')] ?? ''
}

/**
 * Everything the margin math looks up, loaded once. The summary on the Money page scores
 * every order in a period, so it loads this once instead of querying per order.
 */
export interface MarginContext {
  titleToId: Record<string, string>
  nameToId: Record<string, string>   // titleToId keyed by nameKey, for lines with no product link
  idToTitle: Record<string, string>
  comps: Record<string, { sid: string; q: number }[]>
  cost: Record<string, number | null>
  faireEmails: Set<string>
  referred: Set<number>
  labels: Map<number, number>        // order number -> what its shipping label cost
}

export async function loadMarginContext(db: Client): Promise<MarginContext> {
  const products = (await db.execute({ sql: `SELECT sp.shopify_id, sp.title, pl.cost_per_unit FROM shopify_products sp LEFT JOIN product_local pl ON pl.shopify_product_id = sp.shopify_id`, args: [] })).rows as unknown as { shopify_id: string; title: string; cost_per_unit: number | null }[]
  const ctx: MarginContext = { titleToId: {}, nameToId: {}, idToTitle: {}, comps: {}, cost: {}, faireEmails: new Set(), referred: new Set(), labels: new Map() }
  for (const p of products) {
    const sid = String(p.shopify_id)
    ctx.titleToId[p.title] = sid
    ctx.nameToId[nameKey(p.title)] = sid
    ctx.idToTitle[sid] = p.title
    ctx.cost[sid] = p.cost_per_unit != null && Number(p.cost_per_unit) > 0 ? Number(p.cost_per_unit) : null
  }
  const compRows = (await db.execute({ sql: `SELECT bundle_shopify_id, component_shopify_id, quantity FROM product_bundle_components`, args: [] })).rows as unknown as { bundle_shopify_id: string; component_shopify_id: string; quantity: number }[]
  for (const r of compRows) (ctx.comps[String(r.bundle_shopify_id)] ??= []).push({ sid: String(r.component_shopify_id), q: Number(r.quantity) })
  const faire = (await db.execute({ sql: `SELECT email FROM shopify_customers WHERE tags LIKE '%Faire%'`, args: [] })).rows as unknown as { email: string | null }[]
  for (const f of faire) if (f.email) ctx.faireEmails.add(f.email)
  try {
    const ov = (await db.execute({ sql: `SELECT order_number FROM order_margin_overrides WHERE faire_referred = 1`, args: [] })).rows as unknown as { order_number: number }[]
    for (const r of ov) ctx.referred.add(Number(r.order_number))
  } catch { /* no overrides table yet */ }
  try {
    const paid = (await db.execute({ sql: `SELECT order_number, cost FROM order_label_costs WHERE cost IS NOT NULL`, args: [] })).rows as unknown as { order_number: number; cost: number }[]
    for (const r of paid) ctx.labels.set(Number(r.order_number), Number(r.cost))
  } catch { /* no label costs synced yet */ }
  return ctx
}

export function expandJars(ctx: MarginContext, items: ShipLineItem[]) {
  const jars: Record<string, number> = {}
  const add = (sid: string, q: number) => { if (sid && q > 0) jars[sid] = (jars[sid] ?? 0) + q }
  for (const item of items) {
    const qty = item.quantity ?? 0
    if (!qty) continue
    const picks = (item.properties ?? []).filter(p => !p.name.startsWith('_'))
    if (picks.length) { for (const p of picks) add(ctx.titleToId[p.name] ?? '', parseInt(p.value) || 0); continue }
    const sid = lineProductId(ctx.nameToId, item)
    if (ctx.comps[sid]?.length) { for (const c of ctx.comps[sid]) add(c.sid, c.q * qty); continue }
    add(sid, qty)
  }
  return jars
}

export async function computeOrderMargin(db: Client, o: MarginOrderRow, preloaded?: MarginContext): Promise<OrderMargin> {
  const ctx = preloaded ?? await loadMarginContext(db)
  const notes: string[] = []
  const tags: string[] = []
  let items: ShipLineItem[] = []
  try { items = JSON.parse(o.line_items) } catch { /* empty */ }
  let attrs: { name: string; value: string }[] | null = null
  try { attrs = o.note_attributes ? JSON.parse(o.note_attributes) : null } catch { attrs = null }
  let codes: { code: string }[] = []
  try { codes = JSON.parse(o.discount_codes ?? '[]') } catch { /* empty */ }
  const codeNames = codes.map(c => String(c.code ?? '').toUpperCase())

  const revenue = Number(o.current_subtotal_price ?? o.subtotal_price ?? 0)
  const charged = Number(o.current_total_price ?? o.total_price ?? 0)
  const shippingPaid = Math.max(0, r2(charged - revenue - Number(o.total_tax ?? 0)))

  // ── Channel ──
  const attr = (name: string) => attrs?.find(a => a.name.toLowerCase() === name.toLowerCase())?.value
  let isFaire = (o.source_name ?? '').toLowerCase() === 'faire' || /\bfaire\b/i.test(o.tags ?? '') || !!attr('Faire order number')
  if (!isFaire && o.email && attrs === null) {
    // Not synced with the new fields yet: fall back to the customer's Faire tag.
    isFaire = ctx.faireEmails.has(o.email)
  }

  const referred = ctx.referred.has(Number(o.order_number))

  const fees: MarginFee[] = []
  let channel: Channel
  if (isFaire && referred) {
    channel = 'Faire referred'
    const processingText = attr('Faire payment processing fee')
    const processing = money(processingText)
    fees.push({ label: 'Faire commission (referred by WDP, 0%)', amount: 0, source: 'override' })
    fees.push(processing !== null
      ? { label: 'Faire processing', amount: processing, source: 'faire' }
      : { label: 'Faire processing (estimate)', amount: r2(revenue * 0.035 + 0.30), source: 'estimate' })
    const shopifyCommission = money(attr('Faire commission'))
    if (shopifyCommission) notes.push(`Shopify still shows a $${shopifyCommission.toFixed(2)} Faire commission; this order is marked as referred by WDP, so it is counted as $0.`)
  } else if (isFaire) {
    const commissionText = attr('Faire commission')
    const processingText = attr('Faire payment processing fee')
    const commission = money(commissionText)
    const processing = money(processingText)
    if (commission !== null || processing !== null) {
      channel = commission ? 'Faire marketplace' : 'Faire referred'
      fees.push({ label: commission ? `Faire commission${commissionText?.includes('new customer') ? ' (incl. $10 new customer fee)' : ''}` : 'Faire commission (referred, 0%)', amount: commission ?? 0, source: 'faire' })
      if (processing !== null) fees.push({ label: 'Faire processing', amount: processing, source: 'faire' })
    } else if (revenue <= 0) {
      channel = 'Faire'
    } else {
      channel = 'Faire'
      tags.push('fees not synced yet')
      notes.push('Faire fees come from the Shopify order details, which arrive with the next Shopify sync. Until then this assumes a marketplace order: 15% commission plus 3.5% + $0.30 processing.')
      fees.push({ label: 'Faire commission (estimate)', amount: r2(revenue * 0.15), source: 'estimate' })
      fees.push({ label: 'Faire processing (estimate)', amount: r2(revenue * 0.035 + 0.30), source: 'estimate' })
    }
  } else {
    // Hand-typed wholesale orders carry no discount code, only "(Wholesale)" on their lines.
    const wholesaleLines = items.some(i => !i.product_id && /\(wholesale\)/i.test(i.title ?? ''))
    channel = codeNames.includes('WHOLESALE') || wholesaleLines ? 'Direct wholesale' : 'Direct site'
    let gateways: string[] = []
    try { gateways = o.payment_gateways ? JSON.parse(o.payment_gateways) : [] } catch { /* empty */ }
    const cardPaid = o.payment_gateways == null ? charged > 0 : gateways.some(g => /shopify_payments|stripe|paypal|card/i.test(g))
    if (cardPaid && charged > 0) {
      fees.push({ label: `Card fee (estimate, ${(CARD_RATE * 100).toFixed(1)}% + $${CARD_FIXED.toFixed(2)})`, amount: r2(charged * CARD_RATE + CARD_FIXED), source: 'estimate' })
    }
  }

  // ── Product cost: today's cost per jar; bundles and Build A Bundle expand to their jars ──
  const jars = expandJars(ctx, items)
  const idToTitle = ctx.idToTitle
  const costLines: MarginCostLine[] = []
  const missingCost: string[] = []
  let productCost = 0
  let jarCount = 0
  for (const [sid, n] of Object.entries(jars)) {
    const c = ctx.cost[sid] ?? null
    const title = idToTitle[sid] ?? `Product ${sid}`
    costLines.push({ title, jars: n, costEach: c })
    jarCount += n
    if (c === null) missingCost.push(title)
    else productCost += c * n
  }
  costLines.sort((a, b) => b.jars - a.jars || a.title.localeCompare(b.title))
  // A charged line that matches no product would otherwise count as free, with no warning.
  for (const i of items) {
    if (!lineProductId(ctx.nameToId, i) && !(i.properties ?? []).some(p => !p.name.startsWith('_')) && Number((i as { price?: string }).price ?? 0) > 0) missingCost.push(i.title ?? 'Unnamed line')
  }
  if (missingCost.length) notes.push(`No cost per jar for ${missingCost.join(', ')}, so the margin is too high by their cost.`)

  const status = (o.financial_status ?? '').toLowerCase()
  if (status === 'refunded' || status === 'voided') tags.push('refunded')
  else if (status === 'partially_refunded') notes.push('Partly refunded: revenue is what is left after the refund.')
  if (revenue === 0 && (codeNames.includes('SAMPLES') || charged === 0)) tags.push('samples')

  const feeTotal = fees.reduce((s, f) => s + f.amount, 0)
  // 1 Million Jars giving comes out of the margin. Samples and refunded orders give nothing.
  const gives = !tags.includes('samples') && !tags.includes('refunded')
  const giv = givingForOrder(channel, gives ? jarCount : 0, o.created_at)
  const giving = giv.amount
  const margin = r2(revenue - productCost - feeTotal - giving)

  // ── Shipping: what the customer paid minus what the label cost WDP ──
  const shippingQuote = r2(Number(o.total_shipping ?? 0))
  let shipDiscounts: string[] | null = null
  try { shipDiscounts = o.shipping_discounts != null ? JSON.parse(o.shipping_discounts) : null } catch { /* empty */ }
  const discountNames = [...(shipDiscounts ?? []), ...codeNames].map(n => String(n).toUpperCase())
  let labelSource: LabelSource
  const actualLabel = ctx.labels.get(Number(o.order_number))
  if (channel.startsWith('Faire')) labelSource = 'faire'
  else if (actualLabel !== undefined) labelSource = 'actual'
  else if (discountNames.some(n => HAND_DELIVERED_DISCOUNTS.includes(n))) labelSource = 'hand-delivered'
  else if (shippingQuote <= 0) labelSource = 'no shipping'
  // Shipping was discounted but the discount names have not synced yet: every such order so far
  // was delivered in person, so leave the label out until a sync says otherwise.
  else if (shipDiscounts === null && shippingPaid + 0.005 < shippingQuote) labelSource = 'not synced'
  else labelSource = 'quote'
  const labelCost = labelSource === 'actual' ? r2(actualLabel ?? 0)
    : labelSource === 'quote' ? r2(shippingQuote / (1 + SHIPPING_SURCHARGE)) : 0
  const shippingIn = labelSource === 'faire' ? 0 : shippingPaid
  const shipping = r2(shippingIn - labelCost)
  if (labelSource === 'not synced') {
    notes.push(`Shipping was discounted ($${shippingQuote.toFixed(2)} quoted, $${shippingPaid.toFixed(2)} paid). Press Sync so the tool can tell whether it was delivered in person; until then no label cost is counted.`)
  }
  const marginAfter = r2(margin + shipping)
  return {
    channel,
    revenue: r2(revenue),
    productCost: r2(productCost),
    costLines,
    fees,
    giving,
    givingPerJar: giv.perJar,
    margin,
    marginPct: revenue > 0 ? margin / revenue : null,
    perJar: jarCount > 0 ? r2(margin / jarCount) : null,
    jars: jarCount,
    shippingPaid,
    shippingQuote,
    labelCost,
    labelSource,
    shipping,
    marginAfter,
    marginAfterPct: revenue > 0 ? marginAfter / revenue : null,
    perJarAfter: jarCount > 0 ? r2(marginAfter / jarCount) : null,
    missingCost,
    tags,
    notes,
    referred,
  }
}
