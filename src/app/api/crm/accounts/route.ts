import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { CrmError, listAccounts, upsertProspect, type ProspectIn } from '@/lib/crm'
import { syncOrdersSafely } from '@/lib/crmOrders'

export const dynamic = 'force-dynamic'

// CRM accounts for Kyle (signed in). ?view=working|prospects|research|customers|not_now|declined|all&type=&q=
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const db = await getDb()
  await syncOrdersSafely(db)
  return NextResponse.json(await listAccounts(db, { view: sp.get('view') ?? undefined, type: sp.get('type') ?? undefined, q: sp.get('q') ?? undefined }))
}

// Kyle adds his own prospect. It is marked "needs research" so Sal fills it in at the next run.
export async function POST(req: NextRequest) {
  let body: ProspectIn
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Not JSON' }, { status: 400 }) }
  try {
    const db = await getDb()
    const r = await upsertProspect(db, body, 'kyle')
    if (r.status === 'declined') return NextResponse.json({ error: 'You declined this account earlier. Open it from the Declined list to change that.', id: r.id }, { status: 409 })
    return NextResponse.json(r)
  } catch (e) {
    if (e instanceof CrmError) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
}

