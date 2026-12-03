import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { getShopifyConfig, updateInventoryLevel, fetchLocations } from '@/lib/shopify'
import { deductPackSupplies } from '@/lib/shipCatchup'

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

  // Update order assignments
  if (assignments && assignments.length > 0) {
    // Explicit assignments from the pack-queue confirm modal — use as-is
    await db.execute({ sql: `DELETE FROM pack_assignments WHERE shopify_product_id = ?`, args: [shopify_id] })
    for (const a of assignments) {
      if (a.qty > 0) await db.execute({ sql: `INSERT INTO pack_assignments (shopify_product_id, order_number, qty) VALUES (?, ?, ?)`, args: [shopify_id, a.orderNumber, a.qty] })
    }
  } else {
    // No explicit assignments (e.g. product-tab OH update) — auto-allocate FIFO across open orders
    const allProductTitles = (await db.execute({ sql: `SELECT shopify_id, title FROM shopify_products`, args: [] })).rows as unknown as { shopify_id: string; title: string }[]
    const titleToId: Record<string, string> = {}
    for (const p of allProductTitles) titleToId[p.title] = p.shopify_id

    const openOrders = (await db.execute({ sql: `
      SELECT order_number, line_items FROM shopify_orders
      WHERE fulfillment_status IS NULL OR fulfillment_status IN ('unfulfilled','partial')
      ORDER BY created_at ASC
    `, args: [] })).rows as unknown as { order_number: number; line_items: string }[]

    const orderQtys: { orderNumber: number; needed: number }[] = []
    for (const o of openOrders) {
      let items: { product_id: number; fulfillable_quantity: number; quantity: number; properties?: { name: string; value: string }[] }[] = []
      try { items = JSON.parse(o.line_items) } catch { continue }
      let needed = 0
      for (const item of items) {
        const hasBundleProps = item.properties?.some(p => !p.name.startsWith('_'))
        if (hasBundleProps && item.properties) {
          for (const prop of item.properties) {
            if (prop.name.startsWith('_')) continue
            if (titleToId[prop.name] === shopify_id) needed += parseInt(prop.value) || 0
          }
        } else if (String(item.product_id) === shopify_id) {
          needed += item.fulfillable_quantity ?? item.quantity ?? 0
        }
      }
      if (needed > 0) orderQtys.push({ orderNumber: o.order_number, needed })
    }

    let available = Math.max(0, newQty)
    await db.execute({ sql: `DELETE FROM pack_assignments WHERE shopify_product_id = ?`, args: [shopify_id] })
    for (const { orderNumber, needed } of orderQtys) {
      const fill = Math.min(needed, available)
      if (fill > 0) await db.execute({ sql: `INSERT INTO pack_assignments (shopify_product_id, order_number, qty) VALUES (?, ?, ?)`, args: [shopify_id, orderNumber, fill] })
      available -= fill
      if (available <= 0) break
    }
  }

  return NextResponse.json({ ok: true, newQty, supplyUpdates, shopifyWarning })
}
