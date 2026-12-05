'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { STAGES, STAGE_LABEL, TYPES, TYPE_LABEL, type Account, type Stage, type View } from '@/lib/crm'
import { etDay } from '@/lib/dateRange'
import { Due, StagePill, api, typeLabel } from './shared'

// CRM list (A34): every account, filtered by view and type, with "Add prospect".

const VIEW_TABS: { key: View; label: string }[] = [
  { key: 'working', label: 'Working' }, { key: 'prospects', label: 'Prospects' }, { key: 'research', label: 'Needs research' },
  { key: 'customers', label: 'Customers' }, { key: 'not_now', label: 'Not now and lost' }, { key: 'declined', label: 'Declined' },
]

interface ListOut { view: View; accounts: Account[]; counts: { byStage: Record<Stage, number>; research: number } }

export function CrmList() {
  const [view, setView] = useState<View>('working')
  const [type, setType] = useState('')
  const [q, setQ] = useState('')
  const [data, setData] = useState<ListOut | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [today] = useState(() => etDay(Date.now()))

  const load = useCallback(async () => {
    setErr(null)
    try {
      const sp = new URLSearchParams({ view })
      if (type) sp.set('type', type)
      if (q.trim()) sp.set('q', q.trim())
      setData(await api<ListOut>(`/api/crm/accounts?${sp}`))
    } catch (e) { setErr((e as Error).message) }
  }, [view, type, q])

  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t) }, [load, q])

  const by = data?.counts.byStage
  return (
    <>
      {by && (
        <div className="stages">
          {STAGES.filter(s => s !== 'declined' && s !== 'lost').map(s => <div className="stg" key={s}><b>{by[s] ?? 0}</b><span>{STAGE_LABEL[s]}</span></div>)}
        </div>
      )}
      <div className="tb">
        <div className="chips">
          {VIEW_TABS.map(v => (
            <button key={v.key} className={`chip${view === v.key ? ' on' : ''}`} onClick={() => setView(v.key)}>
              {v.label}{v.key === 'research' && data?.counts.research ? ` (${data.counts.research})` : ''}
            </button>
          ))}
        </div>
        <div className="chips">
          <select className="inp" value={type} onChange={e => setType(e.target.value)} aria-label="Type">
            <option value="">All types</option>
            {TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
          <input className="inp" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} aria-label="Search" />
          <button className="btn dark" onClick={() => setAdding(true)}>Add prospect</button>
        </div>
      </div>
      {adding && <AddProspect onClose={() => setAdding(false)} onAdded={() => { setAdding(false); setView('research'); load() }} />}
      {err && <p className="err">{err}</p>}
      <div className="card">
        {!data ? <p className="empty">Loading…</p> : data.accounts.length === 0 ? (
          <p className="empty">{view === 'research' ? 'Nothing waiting on research.' : view === 'declined' ? 'Nothing declined.' : 'No accounts here yet.'}</p>
        ) : data.accounts.map(a => (
          <div className="item" key={a.id}>
            <div className="t">
              <Link href={`/crm/${a.id}`}>{a.name}</Link>
              <StagePill stage={a.stage} />
              {a.needs_research ? <span className="pill wait">Needs research</span> : null}
            </div>
            <div className="s">
              <span className="tx">{typeLabel(a.type)}{a.city ? ` · ${a.city}${a.region ? ', ' + a.region : ''}` : ''}{a.stage === 'declined' && a.decline_note ? ` · ${a.decline_note}` : ''}</span>
            </div>
            {a.stage !== 'declined' && <div className="s"><Due a={a} today={today} /></div>}
          </div>
        ))}
      </div>
    </>
  )
}

function AddProspect({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const [f, setF] = useState({ name: '', website: '', instagram: '', type: '', city: '', note: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) { setErr('Give it a name, even a rough one'); return }
    setBusy(true); setErr(null)
    try { await api('/api/crm/accounts', { method: 'POST', body: JSON.stringify(f) }); onAdded() }
    catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="cs-overlay">
      <div className="cs-shade" onClick={onClose} />
      <form className="cs-sheet" onSubmit={save}>
        <div className="cs-sheet-h"><b>Add prospect</b><button type="button" className="icon" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="cs-sheet-b frm">
          <p className="muted small" style={{ margin: '8px 0' }}>A name is enough. Sal researches it at the next run and fills in why, contact details and a first step.</p>
          <label>Name<input className="inp" value={f.name} onChange={set('name')} autoFocus /></label>
          <label>Website<input className="inp" value={f.website} onChange={set('website')} placeholder="optional" /></label>
          <label>Instagram<input className="inp" value={f.instagram} onChange={set('instagram')} placeholder="@handle, optional" /></label>
          <div className="two">
            <label>Type<select className="inp" value={f.type} onChange={set('type')}><option value="">Not sure</option>{TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
            <label>City<input className="inp" value={f.city} onChange={set('city')} placeholder="optional" /></label>
          </div>
          <label>What you know<textarea className="inp" rows={3} value={f.note} onChange={set('note')} placeholder="optional, e.g. met the owner at the market" /></label>
          {err && <p className="err">{err}</p>}
          <div className="acts"><button className="btn dark" disabled={busy}>{busy ? 'Adding…' : 'Add'}</button><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
        </div>
      </form>
    </div>
  )
}
