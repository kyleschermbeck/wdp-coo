import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { allocate, currentAllocation, savePins } from '@/lib/packAllocation'

export async function POST(req: NextRequest) {
  const { shopify_id, new_qty } = await req.json() as { shopify_id: string; new_qty?: number }
  if (!shopify_id) return NextResponse.json({ error: 'shopify_id required' }, { status: 400 })

  const db = await getDb()
  // Who holds jars before the count changes, so they keep them
  const { orders, current } = await currentAllocation(db, shopify_id)

  // If new_qty is provided (e.g. downward correction from product tab), write it first
  if (new_qty !== undefined) {
    await db.execute({ sql: `UPDATE shopify_products SET inventory_quantity = ? WHERE shopify_id = ?`, args: [new_qty, shopify_id] })
  }

  const product = (await db.execute({ sql: `SELECT inventory_quantity FROM shopify_products WHERE shopify_id = ?`, args: [shopify_id] })).rows[0] as unknown as { inventory_quantity: number } | undefined
  if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 })

  await savePins(db, shopify_id, allocate(orders, product.inventory_quantity, current))

  return NextResponse.json({ ok: true, allocated: orders.length })
}
