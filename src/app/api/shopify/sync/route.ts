import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { syncShopifyData } from '@/lib/shopify'
import { syncOrdersSafely } from '@/lib/crmOrders'

export async function POST() {
  const db = await getDb()
  try {
    const result = await syncShopifyData(db)
    // Link any new orders to their CRM accounts (A34).
    const crm = await syncOrdersSafely(db)
    return NextResponse.json({ ...result, crm })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
