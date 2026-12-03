import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { marginSummary } from '@/lib/marginSummary'

// Margin per order summary (A16) for the Money page. Read only. ?days=7|30|90, or omit for all.
export async function GET(req: NextRequest) {
  const d = Number(req.nextUrl.searchParams.get('days'))
  const days = [7, 30, 90].includes(d) ? d : null
  const db = await getDb()
  return NextResponse.json(await marginSummary(db, days))
}
