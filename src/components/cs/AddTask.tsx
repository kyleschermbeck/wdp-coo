'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { TASK_OWNERS } from '@/lib/csRoles'

// "Add task" (Kyle, 2026-12-07). A short form: title, who owns it, epic, optional due date and sub-tasks (one per line).
// The task is saved in the app at once and Rosemary files it into the C-Suite folder at the next publish.
export function AddTaskForm({ epics }: { epics: { num: number; id: string; title: string }[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [owner, setOwner] = useState('kyle')
  const [epic, setEpic] = useState('')
  const [due, setDue] = useState('')
  const [steps, setSteps] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/cs-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, owner, epic: Number(epic), due, steps: steps.split('\n') }) })
      const j = await r.json().catch(() => ({})) as { num?: number; error?: string }
      if (!r.ok || !j.num) throw new Error(j.error ?? 'Could not save')
      setOpen(false); setTitle(''); setDue(''); setSteps('')
      router.push(`/work/${j.num}`)
      router.refresh()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <button type="button" className="btn dark" onClick={() => setOpen(true)}><Plus size={14} /> Add task</button>
      {open && (
        <div className="cs-overlay" role="dialog" aria-modal="true" aria-label="Add task">
          <div className="cs-shade" onClick={() => setOpen(false)} />
          <div className="cs-sheet">
            <div className="cs-sheet-h"><b>Add a task</b><button className="icon" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button></div>
            <form className="cs-sheet-b frm" onSubmit={save}>
              <label>Task
                <input className="inp" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required autoFocus placeholder="What needs doing?" />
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
                  <option value="">Pick an epic</option>
                  {epics.map(e => <option key={e.num} value={e.num}>{e.id} &middot; {e.title}</option>)}
                </select>
              </label>
              <label>Sub-tasks (optional, one per line)
                <textarea className="inp" rows={3} value={steps} onChange={e => setSteps(e.target.value)} placeholder={'Write the post\nPublish it'} />
              </label>
              {err && <p className="err" role="alert">{err}</p>}
              <div className="acts" style={{ marginTop: 0 }}>
                <button className="btn dark" type="submit" disabled={busy}>{busy ? 'Saving' : 'Add task'}</button>
                <button className="btn" type="button" onClick={() => setOpen(false)}>Cancel</button>
              </div>
              <p className="muted small" style={{ margin: 0 }}>It shows up right away. Rosemary files it into the plan at the next publish.</p>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
