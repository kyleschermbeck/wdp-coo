import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { CrmError, deleteAccount, getAccount, runAction, updateDetails } from '@/lib/crm'
import { accountOrders } from '@/lib/crmOrders'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }
const idOf = async (ctx: Ctx) => { const n = Number((await ctx.params).id); return Number.isInteger(n) && n > 0 ? n : null }
const fail = (e: unknown) => {
  if (e instanceof CrmError) return NextResponse.json({ error: e.message }, { status: e.status })
  throw e
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const id = await idOf(ctx)
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const db = await getDb()
  const r = await getAccount(db, id)
  return r ? NextResponse.json({ ...r, ...(await accountOrders(db, id)) }) : NextResponse.json({ error: 'Not found' }, { status: 404 })
}

// Kyle edits details or the follow-up date.
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const id = await idOf(ctx)
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const db = await getDb()
    await updateDetails(db, id, await req.json())
    return NextResponse.json(await getAccount(db, id))
  } catch (e) { return fail(e) }
}

// One-tap actions: sent, replied, visited, not_now, snooze, decline, log, add_person, remove_person, stage, draft, clear_draft.
export async function POST(req: NextRequest, ctx: Ctx) {
  const id = await idOf(ctx)
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    return NextResponse.json(await runAction(await getDb(), id, await req.json(), 'kyle'))
  } catch (e) { return fail(e) }
}

// Delete is for mistakes and duplicates only. Declining keeps the record so agents never suggest it again.
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const id = await idOf(ctx)
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const body = await req.json().catch(() => ({})) as { reason?: string }
    await deleteAccount(await getDb(), id, String(body.reason ?? ''))
    return NextResponse.json({ ok: true })
  } catch (e) { return fail(e) }
}
