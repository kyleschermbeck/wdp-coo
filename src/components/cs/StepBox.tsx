'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Check } from 'lucide-react'

// The checkbox on a sub-task (Kyle, 2026-12-07: he can tick sub-tasks in the app; nothing else on a ticket changes here).
// Shows the change at once, saves it, then refreshes the page data. If saving fails it goes back and says so.
export function StepBox({ ticket, index, done }: { ticket: number; index: number; done: boolean }) {
  const router = useRouter()
  const [on, setOn] = useState(done)
  const [seen, setSeen] = useState(done)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (seen !== done) { setSeen(done); setOn(done) }
  const flip = async () => {
    if (busy) return
    const next = !on
    setOn(next); setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/cs-tasks/step', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket, step: index, done: next }) })
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not save')
      router.refresh()
    } catch (e) { setOn(!next); setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <>
      <button type="button" className={`box tick${on ? ' on' : ''}`} role="checkbox" aria-checked={on} aria-label={on ? 'Mark sub-task not done' : 'Mark sub-task done'} onClick={flip} disabled={busy}>
        {on && <Check size={11} strokeWidth={3} />}
      </button>
      {err && <span className="err" role="alert" style={{ margin: 0 }}>{err}</span>}
    </>
  )
}
