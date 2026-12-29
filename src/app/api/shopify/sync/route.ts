import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { syncShopifyData } from '@/lib/shopify'
import { syncOrdersSafely } from '@/lib/crmOrders'
import { syncLabelCosts } from '@/lib/labelCosts'

export async function POST() {
  const db = await getDb()
  try {
    const result = await syncShopifyData(db)
    // Link any new orders to their CRM accounts (A34).
    const crm = await syncOrdersSafely(db)
    // A label price that cannot be read never fails the sync.
    const labels = await syncLabelCosts(db).catch(() => null)
    return NextResponse.json({ ...result, crm, labels })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
