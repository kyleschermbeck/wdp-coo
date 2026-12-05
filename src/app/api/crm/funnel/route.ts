import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { fileOrder, funnelData } from '@/lib/crmFunnel'

export const dynamic = 'force-dynamic'

// CRM Funnel tab (A34): stage counts by type and orders sorted into the revenue plan's streams.
export async function GET() {
  return NextResponse.json(await funnelData(await getDb()))
}

// Kyle files one order under a stream ({ shopify_id, stream }), or clears it with stream: null.
export async function POST(req: NextRequest) {
  try {
    const b = await req.json() as { shopify_id?: string; stream?: string | null }
    const db = await getDb()
    await fileOrder(db, String(b.shopify_id ?? ''), b.stream ?? null)
    return NextResponse.json(await funnelData(db))
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }) }
}
