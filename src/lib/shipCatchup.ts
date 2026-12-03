import type { Client } from '@libsql/client'

// Ship-time catch-up (Kyle, 2026-12-02).
// Kyle sometimes ships an order before logging the jars he packed for it. Before this,
// shipping only took jars off On Hand, so unlogged jars never used up Labeled jars or
// supplies, and they ate On Hand that belonged to other orders.
//
// Now, when an order ships (fulfilled in the app or in Shopify), each jar in it is either:
// - covered: it was logged as packed (assigned to this order, or free On Hand stock), so
//   it comes off On Hand like before; or
// - caught up: it was never logged, so it counts as packed at shipping. It uses Labeled
//   jars first and then deducts ingredients, jars and labels, exactly like a pack log,
//   without touching On Hand. Each catch-up is recorded in pack_catchups for the Queue tab.

interface LineItemProperty { name: string; value: string }
export interface ShipLineItem {
  title?: string
  product_id: number | null
  quantity?: number
  fulfillable_quantity?: number
  properties?: LineItemProperty[]
}

export interface Catchup { shopifyId: string; title: string; qty: number; fromLabeled: number }

// The live database (Turso) skips initSchema, so the table is created here on first use.
let tableReady = false
async function ensureCatchupTable(db: Client) {
  if (tableReady) return
  await db.execute({ sql: `CREATE TABLE IF NOT EXISTS pack_catchups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number INTEGER NOT NULL,
    shopify_product_id TEXT NOT NULL,
    title TEXT NOT NULL,
    qty INTEGER NOT NULL,
    from_labeled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`, args: [] })
  tableReady = true
}

const OPEN = `(o.fulfillment_status IS NULL OR o.fulfillment_status IN ('unfulfilled','partial'))`

async function num(db: Client, sql: string, args: (string | number)[]): Promise<number> {
  const row = (await db.execute({ sql, args })).rows[0] as unknown as Record<string, unknown> | undefined
  const v = row ? Object.values(row)[0] : 0
  return Number(v ?? 0) || 0
}

/**
 * Jars per blend in an order, keyed by blend shopify_id. Expands Build A Bundle picks
 * (line item properties) and fixed bundles (product_bundle_components), like the Queue does.
 */
export async function jarsInOrder(db: Client, items: ShipLineItem[], qtyOf: (i: ShipLineItem) => number) {
  const products = (await db.execute({ sql: `SELECT shopify_id, title FROM shopify_products`, args: [] })).rows as unknown as { shopify_id: string; title: string }[]
  const titleToId: Record<string, string> = {}
  const idToTitle: Record<string, string> = {}
  for (const p of products) { titleToId[p.title] = String(p.shopify_id); idToTitle[String(p.shopify_id)] = p.title }
  const compRows = (await db.execute({ sql: `SELECT bundle_shopify_id, component_shopify_id, quantity FROM product_bundle_components`, args: [] })).rows as unknown as { bundle_shopify_id: string; component_shopify_id: string; quantity: number }[]
  const comps: Record<string, { sid: string; q: number }[]> = {}
  for (const r of compRows) (comps[String(r.bundle_shopify_id)] ??= []).push({ sid: String(r.component_shopify_id), q: Number(r.quantity) })

  const jars: Record<string, number> = {}
  const add = (sid: string, q: number) => { if (sid && q > 0) jars[sid] = (jars[sid] ?? 0) + q }
  for (const item of items) {
    const qty = qtyOf(item)
    if (!qty) continue
    const picks = (item.properties ?? []).filter(p => !p.name.startsWith('_'))
    if (picks.length) {
      // Build A Bundle: each pick is "Blend title: jars per bundle". Same reading as the Queue.
      for (const p of picks) add(titleToId[p.name] ?? '', parseInt(p.value) || 0)
      continue
    }
    const sid = item.product_id ? String(item.product_id) : ''
    if (comps[sid]?.length) { for (const c of comps[sid]) add(c.sid, c.q * qty); continue }
    add(sid, qty)
  }
  return { jars, idToTitle }
}

/**
 * Deducts what packing `qty` jars of one blend uses: Labeled jars first, then ingredients for
 * every jar, then jars and labels for the jars that were not already labeled.
 * Shared by the pack log (/api/inventory/log-pack) and the ship-time catch-up.
 * Returns how many came from Labeled jars and the new ingredient levels.
 */
export async function deductPackSupplies(db: Client, shopifyId: string, qty: number) {
  const currentLabeled = await num(db, `SELECT qty FROM labeled_jars WHERE shopify_product_id = ?`, [shopifyId])
  const fromLabeled = Math.min(qty, Math.max(0, currentLabeled))
  const remainingQty = qty - fromLabeled
  if (fromLabeled > 0) {
    await db.execute({ sql: `UPDATE labeled_jars SET qty = ? WHERE shopify_product_id = ?`, args: [currentLabeled - fromLabeled, shopifyId] })
  }

  const ingredients = (await db.execute({ sql: `
    SELECT pi.supply_id, pi.tbsp, s.package_weight, s.package_extra_oz, s.oz_per_tbsp, s.containers_on_hand
    FROM product_ingredients pi JOIN supplies s ON s.id = pi.supply_id
    WHERE pi.shopify_product_id = ?
  `, args: [shopifyId] })).rows as unknown as { supply_id: number; tbsp: number; package_weight: number | null; package_extra_oz: number | null; oz_per_tbsp: number | null; containers_on_hand: number }[]

  const supplyUpdates: { id: number; newContainers: number }[] = []
  for (const ing of ingredients) {
    const totalOz = (ing.package_weight ?? 0) * 16 + (ing.package_extra_oz ?? 0)
    const tbspPerContainer = (totalOz > 0 && ing.oz_per_tbsp) ? totalOz / ing.oz_per_tbsp : null
    if (!tbspPerContainer) continue // can't deduct without calibration data
    const newContainers = Math.max(0, (ing.containers_on_hand ?? 0) - (qty * ing.tbsp) / tbspPerContainer)
    await db.execute({ sql: `UPDATE supplies SET containers_on_hand = ? WHERE id = ?`, args: [newContainers, ing.supply_id] })
    supplyUpdates.push({ id: ing.supply_id, newContainers })
  }

  if (remainingQty > 0) {
    const packaging = (await db.execute({ sql: `
      SELECT pp.supply_id, s.containers_on_hand, CASE WHEN s.name LIKE '%Label%' THEN 1 ELSE 0 END AS is_label
      FROM product_packaging pp JOIN supplies s ON s.id = pp.supply_id
      WHERE pp.shopify_product_id = ?
    `, args: [shopifyId] })).rows as unknown as { supply_id: number; containers_on_hand: number; is_label: number }[]
    for (const pkg of packaging) {
      if (pkg.is_label) {
        const current = await num(db, `SELECT units_on_hand FROM product_label_inventory WHERE shopify_product_id = ? AND supply_id = ?`, [shopifyId, pkg.supply_id])
        await db.execute({ sql: `
          INSERT INTO product_label_inventory (shopify_product_id, supply_id, units_on_hand) VALUES (?, ?, ?)
          ON CONFLICT(shopify_product_id, supply_id) DO UPDATE SET units_on_hand = excluded.units_on_hand
        `, args: [shopifyId, pkg.supply_id, Math.max(0, current - remainingQty)] })
      } else {
        await db.execute({ sql: `UPDATE supplies SET containers_on_hand = ? WHERE id = ?`, args: [Math.max(0, (pkg.containers_on_hand ?? 0) - remainingQty), pkg.supply_id] })
      }
    }
  }
  return { fromLabeled, supplyUpdates }
}

/**
 * Settles a shipped order once. Safe to call from both the app's Fulfill button and the
 * Shopify sync: the inventory_deducted flag is claimed first, so an order settles only once.
 */
export async function settleShippedOrder(
  db: Client,
  order: { shopifyId: string; orderNumber: number; lineItems: ShipLineItem[] },
  qtyOf: (i: ShipLineItem) => number,
): Promise<{ settled: boolean; catchups: Catchup[] }> {
  const claim = await db.execute({
    sql: `UPDATE shopify_orders SET inventory_deducted = 1 WHERE shopify_id = ? AND COALESCE(inventory_deducted, 0) = 0`,
    args: [order.shopifyId],
  })
  if (!claim.rowsAffected) return { settled: false, catchups: [] }

  const { jars, idToTitle } = await jarsInOrder(db, order.lineItems, qtyOf)
  const catchups: Catchup[] = []
  for (const [sid, qty] of Object.entries(jars)) {
    const exists = await num(db, `SELECT COUNT(*) FROM shopify_products WHERE shopify_id = ?`, [sid])
    if (!exists) continue
    const ohRaw = await num(db, `SELECT inventory_quantity FROM shopify_products WHERE shopify_id = ?`, [sid])
    const oh = Math.max(0, ohRaw)
    const assignedHere = await num(db, `SELECT COALESCE(SUM(qty), 0) FROM pack_assignments WHERE shopify_product_id = ? AND order_number = ?`, [sid, order.orderNumber])
    const assignedOther = await num(db, `
      SELECT COALESCE(SUM(pa.qty), 0) FROM pack_assignments pa JOIN shopify_orders o ON o.order_number = pa.order_number
      WHERE pa.shopify_product_id = ? AND pa.order_number <> ? AND ${OPEN}
    `, [sid, order.orderNumber])
    const free = Math.max(0, oh - assignedOther)
    const covered = Math.min(qty, oh, assignedHere + free)
    const unlogged = qty - covered

    if (covered > 0) {
      await db.execute({ sql: `UPDATE shopify_products SET inventory_quantity = MAX(0, inventory_quantity - ?) WHERE shopify_id = ?`, args: [covered, sid] })
    }
    await db.execute({ sql: `DELETE FROM pack_assignments WHERE shopify_product_id = ? AND order_number = ?`, args: [sid, order.orderNumber] })

    if (unlogged > 0) {
      await ensureCatchupTable(db)
      const { fromLabeled } = await deductPackSupplies(db, sid, unlogged)
      const title = idToTitle[sid] ?? sid
      await db.execute({
        sql: `INSERT INTO pack_catchups (order_number, shopify_product_id, title, qty, from_labeled) VALUES (?, ?, ?, ?, ?)`,
        args: [order.orderNumber, sid, title, unlogged, fromLabeled],
      })
      catchups.push({ shopifyId: sid, title, qty: unlogged, fromLabeled })
    }
  }
  return { settled: true, catchups }
}
