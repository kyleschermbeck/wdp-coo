import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { inRange, rangeFromParams } from '@/lib/dateRange'

// ?from=YYYY-MM-DD&to=YYYY-MM-DD (Eastern days, inclusive), ?all=1, or the older ?days=N. Default: last 90 days.
export async function GET(request: Request) {
  const db = await getDb()
  const { searchParams } = new URL(request.url)
  const range = rangeFromParams(searchParams, 90)
  const email = searchParams.get('email')

  const rows = email
    ? (await db.execute({ sql: `SELECT * FROM shopify_orders WHERE email = ? ORDER BY created_at DESC`, args: [email] })).rows
    : (await db.execute({ sql: `SELECT * FROM shopify_orders ORDER BY created_at DESC`, args: [] })).rows

  return NextResponse.json(rows.filter(o => inRange(String(o.created_at), range)))
}
