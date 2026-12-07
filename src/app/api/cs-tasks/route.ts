import { NextRequest, NextResponse } from 'next/server'
import { getRawSnapshot } from '@/lib/csuite'
import { addTask, type NewTaskInput } from '@/lib/csTasks'

export const dynamic = 'force-dynamic'

// POST { title, owner, epic, due?, steps? }. Kyle adds a task from the app (he is signed in). The task is stored in the app and
// filed into the C-Suite folder's ticket list at Rosemary's next publish. Nothing else about tickets can be changed here.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as NewTaskInput | null
  if (!b) return NextResponse.json({ error: 'Not JSON' }, { status: 400 })
  const r = await getRawSnapshot()
  if (r.state !== 'ok') return NextResponse.json({ error: 'The plan has not loaded yet. Try again in a minute.' }, { status: 503 })
  try {
    const num = await addTask(r.snapshot, b)
    return NextResponse.json({ ok: true, num })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }
}
