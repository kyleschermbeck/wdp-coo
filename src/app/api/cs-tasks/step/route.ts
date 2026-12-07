import { NextRequest, NextResponse } from 'next/server'
import { getRawSnapshot } from '@/lib/csuite'
import { setStep } from '@/lib/csTasks'

export const dynamic = 'force-dynamic'

// POST { ticket, step, done }. Kyle ticks or unticks one sub-task (step is its position, starting at 0).
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as { ticket?: number; step?: number; done?: boolean } | null
  const ticket = Number(b?.ticket), step = Number(b?.step)
  if (!Number.isInteger(ticket) || ticket < 1 || !Number.isInteger(step) || step < 0 || typeof b?.done !== 'boolean') {
    return NextResponse.json({ error: 'ticket, step and done are needed' }, { status: 400 })
  }
  const r = await getRawSnapshot()
  if (r.state !== 'ok') return NextResponse.json({ error: 'The plan has not loaded yet. Try again in a minute.' }, { status: 503 })
  try {
    await setStep(r.snapshot, ticket, step, b.done)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 })
  }
}
