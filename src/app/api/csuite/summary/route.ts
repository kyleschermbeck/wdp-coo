import { NextResponse } from 'next/server'
import { getCsuiteSnapshot, waitingCount } from '@/lib/csuite'

export const dynamic = 'force-dynamic'

// Counts for the navigation badges. Read only, behind the sign-in like every other API route.
export async function GET() {
  const r = await getCsuiteSnapshot()
  if (r.state !== 'ok') return NextResponse.json({ waiting: 0, publishedAt: null })
  return NextResponse.json({ waiting: waitingCount(r.snapshot), publishedAt: r.publishedAt })
}
