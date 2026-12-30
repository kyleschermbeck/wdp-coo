import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { currentAllocation, savePins } from '@/lib/packAllocation'

// PUT: move packed jars from one open order to another that is waiting on the same product.
// { shopify_product_id, from_order_number, to_order_number, qty }
export async function PUT(req: NextRequest) {
  const { shopify_product_id, from_order_number, to_order_number, qty } = await req.json()
  if (!shopify_product_id || !from_order_number || !to_order_number || !Number.isInteger(qty) || qty <= 0 || from_order_number === to_order_number) {
    return NextResponse.json({ error: 'shopify_product_id, two different orders and a whole qty are required' }, { status: 400 })
  }
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

  const db = await getDb()
  const { orders, current } = await currentAllocation(db, shopify_product_id)

  const have = current[from_order_number] ?? 0
  if (qty > have) return bad(`Only ${have} set aside for that order now`)
  const target = orders.find(o => o.orderNumber === to_order_number)
  const room = target ? target.needed - (current[to_order_number] ?? 0) : 0
  if (room <= 0) return bad('That order is not waiting on this blend')
  if (qty > room) return bad(`That order only needs ${room} more`)

  // Every order's jars are saved, not just these two, so none of the others shift
  current[from_order_number] = have - qty
  current[to_order_number] = (current[to_order_number] ?? 0) + qty
  await savePins(db, shopify_product_id, current)

  return NextResponse.json({ ok: true })
}
