import type { Client } from '@libsql/client'
import { ensureCrm } from './crm'
import { ensureOrderLinks } from './crmOrders'

// CRM Funnel tab (A34, Kyle 2026-12-05): the customer funnel by account type, and each month's revenue
// by the six streams of the Q1 revenue plan (wdp-c-suite ops/plans/revenue-plan-q1-2027.md, section 1.3).
// Read only, apart from crm_order_streams, where Kyle files an order the rules can't place.

export { STREAMS, STREAM_KEYS, GOAL, monthPlan, type StreamKey } from './streams'
import { STREAM_KEYS, type StreamKey } from './streams'

export interface FunnelOrder {
  shopify_id: string; name: string; date: string; month: string; subtotal: number
  account_id: number | null; account: string | null
  /** The stream this order counts toward, or 'unsorted' when no rule fits and Kyle hasn't filed it. */
  stream: StreamKey | 'unsorted'; auto: StreamKey | 'unsorted'; filed: boolean; why: string
}
export interface StageCount { type: string | null; stage: string; n: number; ready: number }

let streamsReady = false
async function ensureStreams(db: Client) {
  await ensureOrderLinks(db)
  if (streamsReady) return
  await db.execute(`CREATE TABLE IF NOT EXISTS crm_order_streams (
    shopify_id TEXT PRIMARY KEY,
    stream TEXT NOT NULL,
    set_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`)
  try { await db.execute(`ALTER TABLE shopify_orders ADD COLUMN current_subtotal_price REAL`) } catch { /* already exists */ }
  streamsReady = true
}

function attr(json: string | null, name: string): string | null {
  try {
    const v = (JSON.parse(json ?? '[]') as { name?: string; value?: string }[]).find(a => (a.name ?? '').toLowerCase() === name.toLowerCase())?.value
    return v?.trim() || null
  } catch { return null }
}

interface Row {
  shopify_id: string; order_name: string | null; order_number: number | null; created_at: string; sub: number | string | null
  source_name: string | null; note_attributes: string | null; tags: string | null
  account_id: number | null; account: string | null; type: string | null; filed: string | null
}

/**
 * The rules, in order (Finny, 2026-12-05):
 * - Faire: a store's first order is "inbound" when Faire charged its new-customer fee, or "through your link" when
 *   the commission was 0%. Every later order from that store is a Faire reorder.
 * - Accounts typed gifting buyer, fundraising group or direct wholesale count toward gifting, fundraising and
 *   new retailers.
 * - Draft orders that match none of those wait for Kyle to file them. Everything else is the direct site.
 */
export async function funnelData(db: Client): Promise<{ stages: StageCount[]; orders: FunnelOrder[] }> {
  await ensureCrm(db)
  await ensureStreams(db)
  const stages = (await db.execute(`SELECT type, stage, COUNT(*) AS n,
      SUM(CASE WHEN (draft_text IS NOT NULL AND draft_text != '') OR (ig_text IS NOT NULL AND ig_text != '') THEN 1 ELSE 0 END) AS ready
    FROM crm_accounts GROUP BY type, stage`)).rows.map(r => ({ type: (r.type as string | null) ?? null, stage: String(r.stage), n: Number(r.n), ready: Number(r.ready ?? 0) }))

  const rows = (await db.execute(`SELECT o.shopify_id, o.order_name, o.order_number, o.created_at,
      COALESCE(o.current_subtotal_price, o.subtotal_price) AS sub, o.source_name, o.note_attributes, o.tags,
      l.account_id, a.name AS account, a.type, s.stream AS filed
    FROM shopify_orders o
    LEFT JOIN crm_order_links l ON l.shopify_id = o.shopify_id
    LEFT JOIN crm_accounts a ON a.id = l.account_id
    LEFT JOIN crm_order_streams s ON s.shopify_id = o.shopify_id
    WHERE lower(COALESCE(o.financial_status, '')) NOT IN ('voided', 'refunded')
    ORDER BY o.created_at, o.shopify_id`)).rows as unknown as Row[]

  const seen = new Set<string>()
  const orders: FunnelOrder[] = []
  for (const r of rows) {
    const faire = r.source_name === 'faire' || !!attr(r.note_attributes, 'Faire order number')
    const store = attr(r.note_attributes, 'Store name')
    let auto: FunnelOrder['auto']; let why: string
    if (faire) {
      const key = r.account_id != null ? `a${r.account_id}` : `s${(store ?? r.shopify_id).toLowerCase()}`
      const first = !seen.has(key); seen.add(key)
      const commission = attr(r.note_attributes, 'Faire commission') ?? ''
      if (!first) { auto = 'faire_reorders'; why = 'A later Faire order from this store' }
      else if (/\(0(\.0+)?%\)/.test(commission)) { auto = 'retail_link'; why = 'First Faire order at 0% commission (your link)' }
      else { auto = 'faire_inbound'; why = 'First Faire order, found on the marketplace' }
    } else if (r.type === 'gifting_buyer') { auto = 'gifting'; why = 'Account is a gifting buyer' }
    else if (r.type === 'fundraising_group') { auto = 'fundraising'; why = 'Account is a fundraising group' }
    else if (r.type === 'direct_wholesale') { auto = 'retail_link'; why = 'Account is a direct wholesale retailer' }
    else if (r.source_name === 'shopify_draft_order') { auto = 'unsorted'; why = 'Draft order: no rule says which stream' }
    else { auto = 'site'; why = 'Ordered on the website' }

    const subtotal = Number(r.sub ?? 0)
    if (!(subtotal > 0)) continue   // $0 samples and gifts are not revenue
    const filed = r.filed && STREAM_KEYS.includes(r.filed) ? r.filed as StreamKey : null
    const date = String(r.created_at).slice(0, 10)
    orders.push({
      shopify_id: r.shopify_id, name: r.order_name || (r.order_number ? `#${r.order_number}` : r.shopify_id),
      date, month: date.slice(0, 7), subtotal: Math.round(subtotal * 100) / 100,
      account_id: r.account_id ?? null, account: r.account ?? store ?? null,
      stream: filed ?? auto, auto, filed: !!filed, why: filed ? 'Filed by you' : why,
    })
  }
  return { stages, orders }
}

/** Kyle files an order under a stream, or clears it (stream null) to go back to the rules. */
export async function fileOrder(db: Client, shopifyId: string, stream: string | null) {
  await ensureStreams(db)
  if (!shopifyId || typeof shopifyId !== 'string') throw new Error('Missing order')
  if (stream === null) { await db.execute({ sql: `DELETE FROM crm_order_streams WHERE shopify_id = ?`, args: [shopifyId] }); return }
  if (!STREAM_KEYS.includes(stream)) throw new Error('Unknown stream')
  const found = (await db.execute({ sql: `SELECT 1 FROM shopify_orders WHERE shopify_id = ?`, args: [shopifyId] })).rows.length
  if (!found) throw new Error('Order not found')
  await db.execute({ sql: `INSERT INTO crm_order_streams (shopify_id, stream) VALUES (?, ?)
    ON CONFLICT(shopify_id) DO UPDATE SET stream = excluded.stream, set_at = datetime('now')`, args: [shopifyId, stream] })
}
