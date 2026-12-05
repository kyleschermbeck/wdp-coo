import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { dueFollowUps } from '@/lib/crm'
import { syncOrdersSafely } from '@/lib/crmOrders'

export const dynamic = 'force-dynamic'

// "Follow up today" on Today: accounts due today or overdue, plus how many need research.
export async function GET() {
  const db = await getDb()
  await syncOrdersSafely(db)
  return NextResponse.json(await dueFollowUps(db))
}
