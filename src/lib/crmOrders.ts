import type { Client, InValue } from '@libsql/client'
import { addDays, etDay } from './dateRange'
import { STAGE_LABEL, addLog, dropFollowUps, ensureCrm, today, type Account, type Stage } from './crm'

// CRM slice 2 with the Contacts merge (A34, Kyle 2026-12-05): every Shopify order belongs to an account.
// - Faire orders go to the retailer, named by the order's "Store name" (one business account per store).
// - Other orders go to the account that already has that email (on the account or one of its people),
//   or to a new person account for that customer.
// - An order moves the account to First order or Repeat and, for businesses, sets the reorder note
//   30 days after the latest order (revenue plan Q6). The first run spreads overdue reorder notes
//   5 a week, the pace Kyle approved, so Today is not flooded.
// Runs on every CRM read and after a Shopify sync. Only orders not yet linked are looked at, and each
// link is written once (crm_order_links.shopify_id is the key), so running it twice changes nothing.

interface OrderRow {
  shopify_id: string; order_number: number | null; email: string | null; created_at: string
  total_price: number | null; current_total_price: number | null; financial_status: string | null
  source_name: string | null; tags: string | null; note_attributes: string | null
}

const VOID = new Set(['voided', 'refunded'])
const REORDER_NOTE = 'Reorder note (30 days after the last order)'
const PER_WEEK = 5

let orderColsReady = false
export async function ensureOrderLinks(db: Client) {
  await ensureCrm(db)   // creates crm_order_links too
  if (orderColsReady) return
  // The same order columns the Shopify sync adds (A16), so linking works before the first sync too.
  for (const col of ['order_name TEXT', 'note_attributes TEXT', 'source_name TEXT', 'tags TEXT', 'current_total_price REAL']) {
    try { await db.execute(`ALTER TABLE shopify_orders ADD COLUMN ${col}`) } catch { /* already exists */ }
  }
  orderColsReady = true
}

function attr(o: OrderRow, name: string): string | null {
  try {
    const list = JSON.parse(o.note_attributes ?? '[]') as { name?: string; value?: string }[]
    const v = list.find(a => (a.name ?? '').toLowerCase() === name.toLowerCase())?.value
    return v?.trim() || null
  } catch { return null }
}

const isFaire = (o: OrderRow, faireEmails: Set<string>) =>
  (o.source_name ?? '').toLowerCase() === 'faire' || /\bfaire\b/i.test(o.tags ?? '') || !!attr(o, 'Faire order number') ||
  (!!o.email && faireEmails.has(o.email.toLowerCase()))

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const money = (n: number | null) => (n === null || Number.isNaN(n) ? '' : `$${n.toFixed(2)}`)

async function one<T>(db: Client, sql: string, args: InValue[]): Promise<T | undefined> {
  const r = await db.execute({ sql, args })
  return r.rows[0] ? ({ ...(r.rows[0] as object) } as T) : undefined
}

/** Finds the account for an order, creating it the first time. */
async function accountFor(db: Client, o: OrderRow, faire: boolean, customer: { first_name: string | null; last_name: string | null } | undefined): Promise<number> {
  const email = o.email?.trim().toLowerCase() || null
  const person = [customer?.first_name, customer?.last_name].filter(Boolean).join(' ').trim()
  if (faire) {
    const store = attr(o, 'Store name') || person || email || `Faire retailer (order #${o.order_number})`
    const ref = `faire:${norm(store)}`
    const found = await one<{ id: number }>(db, `SELECT id FROM crm_accounts WHERE ref = ? OR lower(name) = ? ORDER BY CASE WHEN ref = ? THEN 0 ELSE 1 END, id LIMIT 1`, [ref, norm(store), ref])
    if (found) return found.id
    await db.execute({ sql: `INSERT INTO crm_accounts (ref, name, kind, type, stage, email, added_by) VALUES (?, ?, 'business', 'faire_retailer', 'prospect', ?, 'system') ON CONFLICT(ref) DO NOTHING`, args: [ref, store, email] })
    const id = (await one<{ id: number }>(db, `SELECT id FROM crm_accounts WHERE ref = ?`, [ref]))!.id
    if (person) await db.execute({ sql: `INSERT INTO crm_people (account_id, name, role, email, source) VALUES (?, ?, 'Buyer', ?, 'Faire order in Shopify')`, args: [id, person, email] })
    await addLog(db, id, 'note', `Added from Faire orders in Shopify.`, 'system', etDay(o.created_at))
    return id
  }
  if (email) {
    const found = await one<{ id: number }>(db,
      `SELECT id FROM crm_accounts WHERE ref = ? OR lower(email) = ? OR id IN (SELECT account_id FROM crm_people WHERE lower(email) = ?)
       ORDER BY CASE WHEN ref = ? THEN 0 WHEN kind = 'business' THEN 1 ELSE 2 END, id LIMIT 1`, [`email:${email}`, email, email, `email:${email}`])
    if (found) return found.id
  }
  const ref = email ? `email:${email}` : `order:${o.shopify_id}`
  const wholesale = /\bwholesale\b/i.test(o.tags ?? '')
  const name = person || email || `Customer (order #${o.order_number})`
  await db.execute({
    sql: `INSERT INTO crm_accounts (ref, name, kind, type, stage, email, added_by) VALUES (?, ?, ?, ?, 'prospect', ?, 'system') ON CONFLICT(ref) DO NOTHING`,
    args: [ref, name, wholesale ? 'business' : 'person', wholesale ? 'direct_wholesale' : 'direct_customer', email],
  })
  return (await one<{ id: number }>(db, `SELECT id FROM crm_accounts WHERE ref = ?`, [ref]))!.id
}

const AHEAD: Record<string, number> = { prospect: 0, contacted: 1, replied: 2, sample_visit: 3, not_now: 0, lost: 0, declined: 0, first_order: 4, repeat: 5 }

/** Links new orders to accounts and updates stages and reorder dates. Returns how many orders were linked. */
export async function syncOrdersToCrm(db: Client): Promise<{ linked: number; accounts: number }> {
  await ensureOrderLinks(db)
  const orders = (await db.execute(`
    SELECT o.shopify_id, o.order_number, o.email, o.created_at, o.total_price, o.current_total_price, o.financial_status,
           o.source_name, o.tags, o.note_attributes
    FROM shopify_orders o LEFT JOIN crm_order_links l ON l.shopify_id = o.shopify_id
    WHERE l.shopify_id IS NULL ORDER BY o.created_at`)).rows.map(r => ({ ...(r as object) })) as OrderRow[]
  if (!orders.length) return { linked: 0, accounts: 0 }

  const firstRun = Number((await db.execute(`SELECT COUNT(*) AS n FROM crm_order_links`)).rows[0]?.n ?? 0) === 0
  const faireEmails = new Set(((await db.execute(`SELECT lower(email) AS e FROM shopify_customers WHERE tags LIKE '%Faire%' AND email IS NOT NULL`)).rows as unknown as { e: string }[]).map(r => r.e))
  const touched = new Set<number>()
  let linked = 0
  for (const o of orders) {
    const faire = isFaire(o, faireEmails)
    const customer = o.email ? await one<{ first_name: string | null; last_name: string | null }>(db,
      `SELECT first_name, last_name FROM shopify_customers WHERE lower(email) = lower(?) LIMIT 1`, [o.email]) : undefined
    const id = await accountFor(db, o, faire, customer)
    const ins = await db.execute({ sql: `INSERT INTO crm_order_links (shopify_id, account_id) VALUES (?, ?) ON CONFLICT(shopify_id) DO NOTHING`, args: [o.shopify_id, id] })
    if (!ins.rowsAffected) continue   // another request linked it first
    linked++
    touched.add(id)
    const total = o.current_total_price ?? o.total_price
    const status = VOID.has((o.financial_status ?? '').toLowerCase()) ? ` (${o.financial_status})` : ''
    await addLog(db, id, 'order', `Order #${o.order_number ?? '?'} · ${money(total)}${faire ? ' · Faire' : ''}${status}`, 'system', etDay(o.created_at))
  }

  // Stages and reorder dates for every account that got an order.
  const now = today()
  const overdue: { id: number; last: string }[] = []
  for (const id of touched) {
    const a = (await one<Account>(db, `SELECT * FROM crm_accounts WHERE id = ?`, [id]))!
    const stats = (await one<{ n: number; last: string | null }>(db, `
      SELECT COUNT(*) AS n, MAX(o.created_at) AS last FROM crm_order_links l JOIN shopify_orders o ON o.shopify_id = l.shopify_id
      WHERE l.account_id = ? AND lower(COALESCE(o.financial_status, '')) NOT IN ('voided', 'refunded')`, [id]))!
    const n = Number(stats.n)
    if (!n || !stats.last) continue
    const last = etDay(stats.last)
    const stage = n >= 2 ? 'repeat' : 'first_order'
    const f: Record<string, InValue> = {}
    if ((AHEAD[stage] ?? 0) > (AHEAD[a.stage] ?? 0) || (a.stage === 'declined' || a.stage === 'lost' || a.stage === 'not_now')) {
      f.stage = stage; f.needs_research = 0; f.decline_reason = null; f.decline_note = null
      await addLog(db, id, 'stage', `${STAGE_LABEL[a.stage as Stage] ?? a.stage} → ${STAGE_LABEL[stage]} (from orders)`, 'system', last)
    }
    if (a.kind === 'business') {
      const due = addDays(last, 30)
      f.follow_up_step = 0; f.follow_up_note = REORDER_NOTE; f.next_follow_up = due
      if (firstRun && due < now) overdue.push({ id, last })
    } else if (f.stage) {
      f.next_follow_up = null; f.follow_up_note = null; f.follow_up_step = 0
    }
    // A suggested message written before this order is out of date (Kyle, 2026-12-16: a shop reordered and still
    // showed the old "since October" reorder note). Clear it, and any queued follow-ups that went with it.
    const stale = !!a.draft_on && a.draft_on <= last
    const staleIg = !!a.ig_on && a.ig_on <= last
    if (stale) Object.assign(f, { draft_text: null, draft_subject: null, draft_channel: null, draft_why: null, draft_by: null, draft_on: null })
    if (staleIg) Object.assign(f, { ig_text: null, ig_why: null, ig_by: null, ig_on: null })
    if (f.stage || stale || staleIg) await dropFollowUps(db, id)
    const keys = Object.keys(f)
    if (keys.length) await db.execute({ sql: `UPDATE crm_accounts SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`, args: [...keys.map(k => f[k]), id] })
  }

  // First run only: spread the overdue reorder notes 5 a week, oldest order first.
  overdue.sort((x, y) => x.last.localeCompare(y.last))
  for (let i = 0; i < overdue.length; i++) {
    await db.execute({ sql: `UPDATE crm_accounts SET next_follow_up = ?, follow_up_note = ? WHERE id = ?`,
      args: [addDays(now, Math.floor(i / PER_WEEK) * 7), `${REORDER_NOTE}, spread 5 a week`, overdue[i].id] })
  }
  return { linked, accounts: touched.size }
}

export interface OrderOut { shopify_id: string; order_number: number | null; created_at: string; total: number | null; financial_status: string | null; fulfillment_status: string | null; faire: boolean; items: { title: string; quantity: number }[] }

/** Orders and money totals for one account, for the account page. */
export async function accountOrders(db: Client, id: number) {
  await ensureOrderLinks(db)
  const rows = (await db.execute({ sql: `
    SELECT o.shopify_id, o.order_number, o.created_at, COALESCE(o.current_total_price, o.total_price) AS total, o.financial_status, o.fulfillment_status,
           o.line_items, o.source_name, o.tags, o.note_attributes
    FROM crm_order_links l JOIN shopify_orders o ON o.shopify_id = l.shopify_id WHERE l.account_id = ? ORDER BY o.created_at DESC`, args: [id] })).rows
    .map(r => ({ ...(r as object) })) as (OrderRow & { total: number | null; fulfillment_status: string | null; line_items: string | null })[]
  const orders: OrderOut[] = rows.map(o => {
    let items: { title: string; quantity: number }[] = []
    try { items = (JSON.parse(o.line_items ?? '[]') as { title?: string; quantity?: number }[]).map(i => ({ title: i.title ?? 'Item', quantity: Number(i.quantity ?? 1) })) } catch { /* keep empty */ }
    return { shopify_id: o.shopify_id, order_number: o.order_number, created_at: o.created_at, total: o.total === null ? null : Number(o.total),
      financial_status: o.financial_status, fulfillment_status: o.fulfillment_status, faire: isFaire(o, new Set()), items }
  })
  const counted = orders.filter(o => !VOID.has((o.financial_status ?? '').toLowerCase()))
  const spent = counted.reduce((s, o) => s + (o.total ?? 0), 0)
  const jars = counted.reduce((s, o) => s + o.items.reduce((t, i) => t + i.quantity, 0), 0)
  return {
    orders,
    totals: { orders: counted.length, spent: Math.round(spent * 100) / 100, avg: counted.length ? Math.round(spent / counted.length * 100) / 100 : 0, units: jars,
      first: counted.length ? etDay(counted[counted.length - 1].created_at) : null, last: counted.length ? etDay(counted[0].created_at) : null },
  }
}

/** Links new Shopify orders before a CRM read. A failure is logged and never blocks the CRM. */
export async function syncOrdersSafely(db: Client) {
  try { return await syncOrdersToCrm(db) } catch (e) { console.error('[CRM] order sync failed', e); return null }
}
