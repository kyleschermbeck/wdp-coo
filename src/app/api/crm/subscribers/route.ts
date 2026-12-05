import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { ensureCrm } from '@/lib/crm'

export const dynamic = 'force-dynamic'

// Subscribers view in the CRM (A34, Contacts merge): Klaviyo profiles that have never ordered and are not
// already a CRM account or a person on one. They are not accounts until Kyle makes one a prospect.
export async function GET() {
  const db = await getDb()
  await ensureCrm(db)
  try {
    const rows = (await db.execute(`
      SELECT kp.klaviyo_id, kp.email, kp.first_name, kp.last_name, kp.created AS subscribed_at,
             GROUP_CONCAT(DISTINCT kpl.list_name) AS lists
      FROM klaviyo_profiles kp
      LEFT JOIN klaviyo_profile_lists kpl ON kp.klaviyo_id = kpl.profile_id
      WHERE kp.email IS NOT NULL
        AND lower(kp.email) NOT IN (SELECT lower(email) FROM shopify_orders WHERE email IS NOT NULL)
        AND lower(kp.email) NOT IN (SELECT lower(email) FROM shopify_customers WHERE email IS NOT NULL AND orders_count > 0)
        AND lower(kp.email) NOT IN (SELECT lower(email) FROM crm_accounts WHERE email IS NOT NULL)
        AND lower(kp.email) NOT IN (SELECT lower(email) FROM crm_people WHERE email IS NOT NULL)
      GROUP BY kp.klaviyo_id
      ORDER BY kp.created DESC`)).rows.map(r => ({ ...(r as object) }))
    return NextResponse.json({ subscribers: rows })
  } catch {
    // Klaviyo was never synced on this database: no tables yet.
    return NextResponse.json({ subscribers: [] })
  }
}
