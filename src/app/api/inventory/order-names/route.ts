import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'

// { "1090": "#13109001", "1088": "#K2RZFJBRG3", ... } — the order name as Shopify and Faire show it.
export async function GET() {
  const db = await getDb()
  try {
    const rows = (await db.execute({ sql: `SELECT order_number, order_name FROM shopify_orders WHERE order_name IS NOT NULL AND order_name <> ''`, args: [] })).rows as unknown as { order_number: number; order_name: string }[]
    return NextResponse.json(Object.fromEntries(rows.map(r => [String(r.order_number), r.order_name])))
  } catch {
    return NextResponse.json({}) // column not added until the next Shopify sync
  }
}
