import type { Client } from '@libsql/client'
import { fetchOrderEvents, getShopifyConfig } from './shopify'

// What each Shopify shipping label actually cost (Kyle, 2026-12-28). Shopify writes it on the
// order's timeline, so the sync reads it from there. It replaces the checkout quote, which carries
// a packing surcharge and is charged to nobody when shipping is free.

const RECHECK_DAYS = 30      // voids and carrier price adjustments arrive after the purchase
const PER_SYNC = 30          // keeps one sync short and under Shopify's rate limit
const PAUSE_MS = 550

const amount = (m: RegExpMatchArray | null) => (m ? parseFloat(m[1].replace(/,/g, '')) : 0)

/** Net label spend from an order's timeline messages, or null when no label was bought. */
export function labelCostFromEvents(messages: string[]): number | null {
  let cost = 0
  let bought = false
  for (const raw of messages) {
    const m = raw.replace(/<[^>]+>/g, '')
    const buy = m.match(/purchased a[^$]*label for \$([\d,]+(?:\.\d+)?)/i)
    if (buy) { bought = true; cost += amount(buy) + amount(m.match(/\$([\d,]+(?:\.\d+)?) shipping insurance/i)) }
    cost -= amount(m.match(/voided a \$([\d,]+(?:\.\d+)?)[^$]*label/i))
    cost += amount(m.match(/price adjustment of \$([\d,]+(?:\.\d+)?)[^$]*label/i))
  }
  return bought ? Math.max(0, Math.round(cost * 100) / 100) : null
}

async function ensureLabelTable(db: Client) {
  await db.execute({ sql: `CREATE TABLE IF NOT EXISTS order_label_costs (
    order_number INTEGER PRIMARY KEY,
    cost REAL,
    checked_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`, args: [] })
}

/** Reads label prices for orders not checked yet, then recent ones not checked today. */
export async function syncLabelCosts(db: Client, limit = PER_SYNC): Promise<{ checked: number; remaining: number }> {
  const config = await getShopifyConfig(db)
  if (!config?.access_token) return { checked: 0, remaining: 0 }
  await ensureLabelTable(db)
  const due = (await db.execute({ sql: `
    SELECT o.shopify_id, o.order_number FROM shopify_orders o
    LEFT JOIN order_label_costs l ON l.order_number = o.order_number
    WHERE COALESCE(o.source_name, '') != 'faire'
      AND (l.order_number IS NULL
        OR (datetime(o.created_at) > datetime('now', ?) AND l.checked_at < datetime('now', '-1 day')))
    ORDER BY l.order_number IS NULL DESC, o.created_at DESC
  `, args: [`-${RECHECK_DAYS} days`] })).rows as unknown as { shopify_id: string; order_number: number }[]

  let checked = 0
  for (const o of due.slice(0, limit)) {
    await new Promise(r => setTimeout(r, PAUSE_MS))
    let messages: string[]
    try { messages = await fetchOrderEvents(config, String(o.shopify_id)) } catch (err) {
      if (String(err).includes('(429)')) break   // rate limited: the next sync carries on
      continue                                    // one unreadable order never blocks the rest
    }
    await db.execute({ sql: `
      INSERT INTO order_label_costs (order_number, cost, checked_at) VALUES (?, ?, datetime('now'))
      ON CONFLICT(order_number) DO UPDATE SET cost = excluded.cost, checked_at = excluded.checked_at
    `, args: [Number(o.order_number), labelCostFromEvents(messages)] })
    checked++
  }
  return { checked, remaining: due.length - checked }
}
