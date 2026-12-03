import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { computeOrderMargin, type MarginOrderRow } from '@/lib/orderMargin'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params
  const db = await getDb()
  // so.* so the margin fields (added by the Shopify sync) are read when present, without failing before.
  const order = (await db.execute({sql: `
    SELECT so.*, sc.first_name, sc.last_name, sc.phone
    FROM shopify_orders so
    LEFT JOIN shopify_customers sc ON sc.email = so.email
    WHERE so.order_number = ?
  `, args: [parseInt(orderNumber)]})).rows[0] as unknown as Record<string, unknown> | undefined

  if (!order) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // Margin per order (A16). A failure here never blocks the order itself.
  let margin = null
  try { margin = await computeOrderMargin(db, order as unknown as MarginOrderRow) } catch (err) {
    console.error('[order margin]', (err as Error).message)
  }
  const { note_attributes: _n, payment_gateways: _p, ...rest } = order
  void _n; void _p
  return NextResponse.json({ ...rest, margin })
}
