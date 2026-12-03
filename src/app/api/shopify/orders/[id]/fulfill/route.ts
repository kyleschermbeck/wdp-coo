import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { getShopifyConfig, fulfillOrder, fetchLocations } from '@/lib/shopify'
import { settleShippedOrder, type Catchup, type ShipLineItem } from '@/lib/shipCatchup'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await getDb()
  const config = await getShopifyConfig(db)
  if (!config?.access_token) return NextResponse.json({ error: 'Shopify not connected' }, { status: 400 })

  try {
    // Get first active location
    let locationId = (await db.execute({sql: `SELECT shopify_id FROM shopify_locations WHERE active = 1 LIMIT 1`, args: []})).rows[0] as unknown as { shopify_id: string } | undefined
    if (!locationId) {
      const locations = await fetchLocations(config)
      const active = locations.find(l => l.active)
      if (!active) return NextResponse.json({ error: 'No active location found' }, { status: 400 })
      locationId = { shopify_id: String(active.id) }
    }

    await fulfillOrder(config, parseInt(id), locationId.shopify_id)

    // Update local cache, then settle the shipped jars once (logged jars leave On Hand,
    // unlogged jars count as packed at shipping; see src/lib/shipCatchup.ts)
    await db.execute({sql: `UPDATE shopify_orders SET fulfillment_status = 'fulfilled' WHERE shopify_id = ?`, args: [id]})
    const orderRow = (await db.execute({sql: `SELECT order_number, line_items FROM shopify_orders WHERE shopify_id = ?`, args: [id]})).rows[0] as unknown as { order_number: number; line_items: string } | undefined
    let catchups: Catchup[] = []
    if (orderRow?.line_items) {
      const lineItems = JSON.parse(orderRow.line_items) as ShipLineItem[]
      const res = await settleShippedOrder(db, { shopifyId: id, orderNumber: Number(orderRow.order_number), lineItems }, i => i.fulfillable_quantity ?? i.quantity ?? 0)
      catchups = res.catchups
    }

    return NextResponse.json({ ok: true, catchups })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
