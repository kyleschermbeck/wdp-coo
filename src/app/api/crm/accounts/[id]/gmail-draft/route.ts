import { NextRequest, NextResponse } from 'next/server'
import { CrmError } from '@/lib/crm'
import { pushToGmail } from '@/lib/crmDraft'
import { getDb } from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST { emoji? }. Kyle is signed in and tapped "Push to Gmail" on an account's suggested email (2026-12-29).
// Puts it in hello@'s Gmail Drafts with the recipient, subject and formatted text. It NEVER sends.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'No such account' }, { status: 404 })
  const b = await req.json().catch(() => null) as { emoji?: string } | null
  try {
    return NextResponse.json(await pushToGmail(await getDb(), id, String(b?.emoji ?? '')))
  } catch (e) {
    if (e instanceof CrmError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error('gmail draft failed', e)
    return NextResponse.json({ error: 'Gmail did not accept the draft. Nothing was sent. Try again in a minute.' }, { status: 502 })
  }
}
