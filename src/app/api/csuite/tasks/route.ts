import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { acknowledge, pending } from '@/lib/csTasks'

export const dynamic = 'force-dynamic'

// How Rosemary's publish script collects what Kyle did in the app (Kyle, 2026-12-07: add tasks and tick sub-tasks in the app).
// Same gate as the other agent routes: the CSUITE_PUBLISH_SECRET bearer token, or a plain 404.
// - pull: the tasks Kyle added and the sub-tasks he ticked that are not in actions.json yet. Read only.
// - ack: the script has filed them and published; marks them filed (and records the ticket number a task was filed under).
function secretOk(req: NextRequest): boolean {
  const secret = process.env.CSUITE_PUBLISH_SECRET
  if (!secret || secret.length < 32) return false
  const sent = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(sent)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const x = await req.json().catch(() => null) as { op?: string; tasks?: { id: number; num: number }[]; ticks?: { ticket: number; step: number; done: boolean }[] } | null
  if (x?.op === 'pull') return NextResponse.json(await pending())
  if (x?.op === 'ack') {
    await acknowledge(Array.isArray(x.tasks) ? x.tasks : [], Array.isArray(x.ticks) ? x.ticks : [])
    return NextResponse.json({ ok: true })
  }
  return NextResponse.json({ error: 'op must be pull or ack' }, { status: 400 })
}
