import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { getShopifyConfig, updateInventoryLevel, fetchLocations } from '@/lib/shopify'
import { deductPackSupplies } from '@/lib/shipCatchup'
import { allocate, currentAllocation, savePins } from '@/lib/packAllocation'

export async function POST(req: NextRequest) {
  const { shopify_id, qty, assignments } = await req.json() as {
    shopify_id: string
    qty: number
    assignments?: { orderNumber: number; qty: number }[]
  }
  if (!shopify_id || !qty || qty <= 0) {
    return NextResponse.json({ error: 'shopify_id and qty required' }, { status: 400 })
  }

  const db = await getDb()
  const config = await getShopifyConfig(db)
  if (!config?.access_token) {
    return NextResponse.json({ error: 'Shopify not connected' }, { status: 400 })
  }

  // Get inventory_item_id and current qty for this product
  const product = (await db.execute({sql: `SELECT inventory_item_id, inventory_quantity FROM shopify_products WHERE shopify_id = ?`, args: [shopify_id]})).rows[0] as unknown as { inventory_item_id: string | null; inventory_quantity: number } | undefined

  if (!product?.inventory_item_id) {
    return NextResponse.json({ error: 'Product not found or not tracked' }, { status: 404 })
  }

  // Get active location
  let locationId = ((await db.execute({sql: `SELECT shopify_id FROM shopify_locations WHERE active = 1 LIMIT 1`, args: []})).rows[0] as unknown as { shopify_id: string } | undefined)?.shopify_id

  if (!locationId) {
    try {
      const locations = await fetchLocations(config)
      const active = locations.find(l => l.active)
      if (active) locationId = String(active.id)
    } catch { /* proceed without location */ }
  }

  // Who holds jars before the new ones are added, so they keep them
  const { orders, current } = await currentAllocation(db, shopify_id)

  // Update Shopify inventory (non-fatal — local DB always updates)
  const newQty = (product.inventory_quantity ?? 0) + qty
  let shopifyWarning: string | null = null
  if (locationId) {
    try {
      await updateInventoryLevel(config, product.inventory_item_id, locationId, newQty)
    } catch (err) {
      shopifyWarning = err instanceof Error ? err.message : 'Shopify update failed'
    }
  } else {
    shopifyWarning = 'No active Shopify location found'
  }
  // Always update local DB regardless of Shopify result
  await db.execute({sql: `UPDATE shopify_products SET inventory_quantity = ? WHERE shopify_id = ?`, args: [newQty, shopify_id]})

  // Labeled jars first, then ingredients, then jars and labels (shared with the ship-time catch-up)
  const { supplyUpdates } = await deductPackSupplies(db, shopify_id, qty)

  // Update order assignments: the confirm window's numbers are the new jars, added to what each order holds.
  // Anything not assigned there fills the remaining needs oldest first.
  for (const a of assignments ?? []) {
    if (a.qty > 0) current[a.orderNumber] = (current[a.orderNumber] ?? 0) + a.qty
  }
  await savePins(db, shopify_id, allocate(orders, newQty, current))

  return NextResponse.json({ ok: true, newQty, supplyUpdates, shopifyWarning })
}
