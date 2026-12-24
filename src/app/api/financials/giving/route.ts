import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { givingSummary } from '@/lib/giving'
import { rangeFromParams } from '@/lib/dateRange'

// Giving (1 Million Jars) summary for the Money page. Read only.
// ?from=YYYY-MM-DD&to=YYYY-MM-DD (Eastern days, inclusive), ?days=N, or nothing for all time.
export async function GET(req: NextRequest) {
  const db = await getDb()
  return NextResponse.json(await givingSummary(db, rangeFromParams(req.nextUrl.searchParams, null)))
}
