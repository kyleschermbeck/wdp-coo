import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { marginSummary } from '@/lib/marginSummary'
import { rangeFromParams } from '@/lib/dateRange'

// Margin per order summary (A16) for the Money page. Read only.
// ?from=YYYY-MM-DD&to=YYYY-MM-DD (Eastern days, inclusive), ?days=N, or nothing for all time.
export async function GET(req: NextRequest) {
  const db = await getDb()
  return NextResponse.json(await marginSummary(db, rangeFromParams(req.nextUrl.searchParams, null)))
}
