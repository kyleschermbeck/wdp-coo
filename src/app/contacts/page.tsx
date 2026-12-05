import { redirect } from 'next/navigation'
import { getDb } from '@/lib/db'
import { syncOrdersSafely } from '@/lib/crmOrders'

// Contacts merged into the CRM (A34, Kyle 2026-12-05). Customers, their orders and email activity now live
// on CRM accounts. Old links, including search results (/contacts?customer=<shopify id>), land on the right record.
export const dynamic = 'force-dynamic'

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { customer } = await searchParams
  if (!customer) redirect('/crm?view=customers')
  let target = '/crm?view=customers'
  try {
    const db = await getDb()
    await syncOrdersSafely(db)
    const c = (await db.execute({ sql: `SELECT email, first_name, last_name FROM shopify_customers WHERE shopify_id = ? LIMIT 1`, args: [customer] })).rows[0] as unknown as { email: string | null; first_name: string | null; last_name: string | null } | undefined
    const email = c?.email?.trim().toLowerCase()
    if (email) {
      const a = (await db.execute({
        sql: `SELECT id FROM crm_accounts WHERE ref = ? OR lower(email) = ? OR id IN (SELECT account_id FROM crm_people WHERE lower(email) = ?) ORDER BY id LIMIT 1`,
        args: [`email:${email}`, email, email],
      })).rows[0] as unknown as { id: number } | undefined
      if (a) target = `/crm/${a.id}`
    }
    if (target === '/crm?view=customers' && c) {
      const name = [c.first_name, c.last_name].filter(Boolean).join(' ') || email || ''
      if (name) target = `/crm?view=all&q=${encodeURIComponent(name)}`
    }
  } catch { /* fall back to the customer list */ }
  redirect(target)
}
