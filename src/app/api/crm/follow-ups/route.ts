import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { dueFollowUps } from '@/lib/crm'

export const dynamic = 'force-dynamic'

// "Follow up today" on Today: accounts due today or overdue, plus how many need research.
export async function GET() {
  return NextResponse.json(await dueFollowUps(await getDb()))
}
