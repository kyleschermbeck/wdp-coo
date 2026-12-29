'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ListPlus, X } from 'lucide-react'
import { TASK_OWNERS } from '@/lib/csRoles'

// "Create a task" on a CRM account (Kyle, 2026-12-29), for things a shop's reply asks of him, like dropping off samples.
// It makes an ordinary ticket (same as Add task on the Work screen), titled with the shop's name, and notes it on the account.

export interface TaskEpic { num: number; id: string; title: string }

const QUICK = ['Drop off samples', 'Mail samples', 'Send the line sheet', 'Call them', 'Visit the shop']

export function CreateTask({ shop, epics, followUp, today, onNote }: {
  shop: string; epics: TaskEpic[]; followUp: string | null; today: string; onNote: (note: string) => Promise<void>
}) {
  const wholesale = epics.find(e => /wholesale|outreach/i.test(e.title)) ?? epics[0]
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [what, setWhat] = useState('')
  const [owner, setOwner] = useState('kyle')
  const [epic, setEpic] = useState(String(wholesale?.num ?? ''))
  const [due, setDue] = useState('')
  const [steps, setSteps] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [made, setMade] = useState<number | null>(null)
  if (!epics.length) return null

  const start = () => { setDue(followUp && followUp >= today ? followUp : ''); setMade(null); setErr(null); setOpen(true) }
  const save = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const task = what.trim()
    if (!task) return
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/cs-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: `${shop}: ${task}`.slice(0, 200), owner, epic: Number(epic), due, steps: steps.split('\n') }) })
      const j = await r.json().catch(() => ({})) as { num?: number; error?: string }
      if (!r.ok || !j.num) throw new Error(j.error ?? 'Could not save')
      setOpen(false); setWhat(''); setSteps(''); setMade(j.num)
      await onNote(`Task A${j.num} added: ${task}`)
      router.refresh()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <div className="acts" style={{ marginTop: 8 }}>
        <button type="button" className="btn" onClick={start}><ListPlus size={14} /> Create a task</button>
        {made && <span className="small muted">Task A{made} added. <Link href={`/work/${made}`} style={{ textDecoration: 'underline' }}>Open it</Link></span>}
      </div>
      {open && (
        <div className="cs-overlay" role="dialog" aria-modal="true" aria-label="Create a task">
          <div className="cs-shade" onClick={() => setOpen(false)} />
          <div className="cs-sheet">
            <div className="cs-sheet-h"><b>Task for {shop}</b><button type="button" className="icon" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button></div>
            <form className="cs-sheet-b frm" onSubmit={save}>
              <div className="chips">{QUICK.map(q => <button type="button" key={q} className={`chip${what === q ? ' on' : ''}`} onClick={() => setWhat(q)}>{q}</button>)}</div>
              <label>Task
                <input className="inp" value={what} onChange={e => setWhat(e.target.value)} maxLength={150} required autoFocus placeholder="What needs doing?" />
              </label>
              <div className="two">
                <label>Who owns it
                  <select className="inp" value={owner} onChange={e => setOwner(e.target.value)}>
                    {TASK_OWNERS.map(o => <option key={o.role} value={o.role}>{o.label}</option>)}
                  </select>
                </label>
                <label>Due date (optional)
                  <input className="inp" type="date" value={due} onChange={e => setDue(e.target.value)} />
                </label>
              </div>
              <label>Epic
                <select className="inp" value={epic} onChange={e => setEpic(e.target.value)} required>
                  {epics.map(e => <option key={e.num} value={e.num}>{e.id} &middot; {e.title}</option>)}
                </select>
              </label>
              <label>Sub-tasks (optional, one per line)
                <textarea className="inp" rows={3} value={steps} onChange={e => setSteps(e.target.value)} />
              </label>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="acts" style={{ marginTop: 0 }}>
                <button className="btn dark" type="submit" disabled={busy}>{busy ? 'Saving' : 'Create task'}</button>
                <button className="btn" type="button" onClick={() => setOpen(false)}>Cancel</button>
              </div>
              <p className="muted small" style={{ margin: 0 }}>It shows on Epics and tickets right away, and on Today once it is due.</p>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
