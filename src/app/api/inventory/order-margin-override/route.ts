import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { ensureOverrideTable } from '@/lib/orderMargin'

// Marks a Faire order as referred by WDP (0% commission) for margin per order (A16).
// Only touches the app's own order_margin_overrides table, never Shopify or Faire.
export async function POST(req: NextRequest) {
  const { order_number, faire_referred } = await req.json() as { order_number?: number; faire_referred?: boolean }
  const n = Number(order_number)
  if (!Number.isInteger(n) || n <= 0) return NextResponse.json({ error: 'order_number required' }, { status: 400 })
  const db = await getDb()
  await ensureOverrideTable(db)
  if (faire_referred) {
    await db.execute({ sql: `INSERT INTO order_margin_overrides (order_number, faire_referred, updated_at) VALUES (?, 1, datetime('now'))
      ON CONFLICT(order_number) DO UPDATE SET faire_referred = 1, updated_at = datetime('now')`, args: [n] })
  } else {
    await db.execute({ sql: `DELETE FROM order_margin_overrides WHERE order_number = ?`, args: [n] })
  }
  return NextResponse.json({ ok: true, order_number: n, faire_referred: !!faire_referred })
}
