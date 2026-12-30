import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { allocate, expandItems, loadBundles, readPins, type ExpandedItem, type LineItem, type OrderNeed, type Pins } from '@/lib/packAllocation'

interface OrderRow {
  id: number
  shopify_id: string
  order_number: number
  email: string
  total_price: number
  fulfillment_status: string | null
  financial_status: string
  line_items: string
  created_at: string
}

interface ProductStock {
  shopify_id: string
  inventory_quantity: number
}

export async function GET() {
  const db = await getDb()

  const orders = (await db.execute({sql: `
    SELECT id, shopify_id, order_number, email, total_price,
           fulfillment_status, financial_status, line_items, created_at
    FROM shopify_orders
    WHERE fulfillment_status IS NULL OR fulfillment_status IN ('unfulfilled', 'partial')
    ORDER BY created_at ASC
  `, args: []})).rows as unknown as OrderRow[]

  const products = (await db.execute({sql: `SELECT shopify_id, title, inventory_quantity FROM shopify_products WHERE status != 'archived'`, args: []})).rows as unknown as (ProductStock & { title: string })[]

  // Use raw inventory_quantity (can be negative = behind on packing)
  const stockMap: Record<string, number> = {}
  const titleToId: Record<string, string> = {}
  for (const p of products) {
    stockMap[p.shopify_id] = p.inventory_quantity
    titleToId[p.title] = p.shopify_id
  }

  const bundles = await loadBundles(db)
  const pins = await readPins(db)

  // Jars per product for every open order (oldest first), then who gets the jars on hand
  const expanded: Record<number, ExpandedItem[]> = {}
  const needsByProduct: Record<string, OrderNeed[]> = {}
  for (const order of orders) {
    let rawItems: LineItem[] = []
    try { rawItems = JSON.parse(order.line_items) } catch { /* skip */ }
    expanded[order.order_number] = expandItems(rawItems, titleToId, bundles)
    for (const ei of expanded[order.order_number]) {
      (needsByProduct[ei.productId] ??= []).push({ orderNumber: order.order_number, needed: ei.quantity })
    }
  }
  const allocated: Record<string, Pins> = {}
  for (const [pid, needs] of Object.entries(needsByProduct)) {
    allocated[pid] = allocate(needs, stockMap[pid] ?? 0, pins[pid] ?? {})
  }

  const result = orders.map(order => {
    const analyzed = expanded[order.order_number].map(ei => {
      const needed = ei.quantity
      const pid = ei.productId
      const inventoryQty = stockMap[pid] ?? 0
      const canFill = allocated[pid]?.[order.order_number] ?? 0

      return {
        title: ei.title,
        variantTitle: ei.variantTitle,
        sku: ei.sku,
        price: ei.price,
        needed,
        inventoryQty,
        onHand: Math.max(0, inventoryQty),
        canFill,
        short: needed - canFill,
        productId: pid,
        assignedQty: pins[pid]?.[order.order_number] ?? 0,
        fromBundle: ei.fromBundle,
      }
    })

    const totalNeeded = analyzed.reduce((s, i) => s + i.needed, 0)
    const totalCanFill = analyzed.reduce((s, i) => s + i.canFill, 0)
    // Order-level deficit: how many jars short across all items in this order
    const totalShort = totalNeeded - totalCanFill

    const status: 'ready' | 'partial' | 'short' =
      totalShort === 0 ? 'ready' : totalCanFill === 0 ? 'short' : 'partial'

    return {
      orderId: order.id,
      shopifyId: order.shopify_id,
      orderNumber: order.order_number,
      email: order.email,
      totalPrice: order.total_price,
      financialStatus: order.financial_status,
      fulfillmentStatus: order.fulfillment_status,
      createdAt: order.created_at,
      items: analyzed,
      totalNeeded,
      totalCanFill,
      totalShort,
      status,
    }
  })

  // Sort: ready first, then partial, then short
  const order = { ready: 0, partial: 1, short: 2 }
  result.sort((a, b) => order[a.status] - order[b.status])

  return NextResponse.json(result)
}
