'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { STAGES, STAGE_LABEL, TYPES, TYPE_LABEL, needsContact, type AccountRow, type Stage, type View } from '@/lib/crm'
import { etDay } from '@/lib/dateRange'
import { CrmFunnel } from './CrmFunnel'
import { Due, StagePill, api, fmtDay, typeLabel } from './shared'

// CRM list (A34): every account, filtered by view and type, with "Add prospect".
// Since the Contacts merge it also holds every customer (from Shopify orders) and Klaviyo subscribers.

type Tab = View | 'subscribers' | 'funnel'
const VIEW_TABS: { key: Tab; label: string }[] = [
  { key: 'funnel', label: 'Funnel' }, { key: 'working', label: 'Working' }, { key: 'prospects', label: 'Prospects' }, { key: 'research', label: 'Needs research' },
  { key: 'customers', label: 'Customers' }, { key: 'faire', label: 'Faire customers' }, { key: 'subscribers', label: 'Subscribers' },
  { key: 'not_now', label: 'Not now and lost' }, { key: 'declined', label: 'Declined' },
]

interface ListOut { view: View; accounts: AccountRow[]; counts: { byStage: Record<Stage, number>; research: number; faire: number }; customers: { count: number; repeat: number; spent: number } }
interface Sub { klaviyo_id: string; email: string; first_name: string | null; last_name: string | null; subscribed_at: string | null; lists: string | null }
const usd = (n: number | null | undefined) => (n ?? 0).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export function CrmList({ initialView, initialQ }: { initialView?: string; initialQ?: string }) {
  const [view, setView] = useState<Tab>(() => VIEW_TABS.some(v => v.key === initialView) || initialView === 'all' ? initialView as Tab : 'working')
  const [type, setType] = useState('')
  const [q, setQ] = useState(initialQ ?? '')
  const [data, setData] = useState<ListOut | null>(null)
  const [subs, setSubs] = useState<Sub[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [refreshing, setRefreshing] = useState<string | null>(null)
  const [fkey, setFkey] = useState(0)   // remounts the Funnel tab after Refresh pulls new orders
  const [today] = useState(() => etDay(Date.now()))
  const router = useRouter()

  const load = useCallback(async () => {
    setErr(null)
    try {
      if (view === 'funnel') return
      if (view === 'subscribers') { setSubs((await api<{ subscribers: Sub[] }>('/api/crm/subscribers')).subscribers); return }
      const sp = new URLSearchParams({ view })
      if (type) sp.set('type', type)
      if (q.trim()) sp.set('q', q.trim())
      setData(await api<ListOut>(`/api/crm/accounts?${sp}`))
    } catch (e) { setErr((e as Error).message) }
  }, [view, type, q])

  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t) }, [load, q])
  useEffect(() => { window.addEventListener('crm-changed', load); return () => window.removeEventListener('crm-changed', load) }, [load])

  // Pulls new orders and customers from Shopify and subscribers from Klaviyo, then links orders to accounts.
  const refresh = async () => {
    setRefreshing('Getting new orders from Shopify…'); setErr(null)
    try {
      await api('/api/shopify/sync', { method: 'POST' })
      setRefreshing('Getting subscribers from Klaviyo…')
      await api('/api/klaviyo/sync', { method: 'POST' }).catch(() => null)
      await load()
      setFkey(k => k + 1)
    } catch (e) { setErr((e as Error).message) } finally { setRefreshing(null) }
  }

  const makeProspect = async (x: Sub) => {
    try {
      const name = [x.first_name, x.last_name].filter(Boolean).join(' ') || x.email
      const r = await api<{ id: number }>('/api/crm/accounts', { method: 'POST', body: JSON.stringify({ name, email: x.email, kind: 'person', type: 'direct_customer', research: false, note: `From Klaviyo subscribers${x.lists ? ` (${x.lists})` : ''}.` }) })
      router.push(`/crm/${r.id}`)
    } catch (e) { setErr((e as Error).message) }
  }

  const by = data?.counts.byStage
  const shownSubs = (subs ?? []).filter(x => !q.trim() || `${x.email} ${x.first_name ?? ''} ${x.last_name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      {by && view !== 'funnel' && (
        <div className="stages">
          {STAGES.filter(s => s !== 'declined' && s !== 'lost').map(s => <div className="stg" key={s}><b>{by[s] ?? 0}</b><span>{STAGE_LABEL[s]}</span></div>)}
        </div>
      )}
      <div className="tb">
        <div className="chips">
          {VIEW_TABS.map(v => (
            <button key={v.key} className={`chip${view === v.key ? ' on' : ''}`} onClick={() => setView(v.key)}>
              {v.label}{v.key === 'research' && data?.counts.research ? ` (${data.counts.research})` : ''}{v.key === 'faire' && data ? ` (${data.counts.faire})` : ''}
            </button>
          ))}
        </div>
        <div className="chips">
          {view !== 'subscribers' && view !== 'funnel' && (
            <select className="inp" value={type} onChange={e => setType(e.target.value)} aria-label="Type">
              <option value="">All types</option>
              {TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          )}
          {view !== 'funnel' && <input className="inp" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} aria-label="Search" />}
          <button className="btn" onClick={refresh} disabled={!!refreshing} title="Get new orders from Shopify and subscribers from Klaviyo">{refreshing ? 'Refreshing…' : 'Refresh'}</button>
          <button className="btn dark" onClick={() => setAdding(true)}>Add prospect</button>
        </div>
      </div>
      {refreshing && <p className="small muted">{refreshing}</p>}
      {adding && <AddProspect onClose={() => setAdding(false)} onAdded={() => { setAdding(false); setView('research'); load() }} />}
      {err && <p className="err">{err}</p>}

      {view === 'customers' && data && (
        <div className="nums wide">
          <div><b>{data.customers.count}</b><span>Customers</span></div>
          <div><b>{data.customers.repeat} ({data.customers.count ? Math.round(data.customers.repeat / data.customers.count * 100) : 0}%)</b><span>Repeat</span></div>
          <div><b>{usd(data.customers.spent)}</b><span>Revenue</span></div>
        </div>
      )}

      {view === 'funnel' ? <CrmFunnel key={fkey} /> : view === 'subscribers' ? (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>Klaviyo subscribers who have never ordered. They are not in your working list until you make one a prospect.</p>
          {!subs ? <p className="empty">Loading…</p> : shownSubs.length === 0 ? <p className="empty">No subscribers to show.</p> : <div className="acards">{shownSubs.map(x => (
            <div className="acard" key={x.klaviyo_id}>
              <div className="t"><span>{[x.first_name, x.last_name].filter(Boolean).join(' ') || x.email}</span></div>
              <div className="s"><span className="tx">{x.email}{x.lists ? ` · ${x.lists}` : ''}{x.subscribed_at ? ` · since ${fmtDay(x.subscribed_at.slice(0, 10))}` : ''}</span></div>
              <div className="acts"><button className="btn sm" onClick={() => makeProspect(x)}>Make a prospect</button></div>
            </div>
          ))}</div>}
        </>
      ) : (
        <>
          {!data ? <p className="empty">Loading…</p> : data.accounts.length === 0 ? (
            <p className="empty">{view === 'research' ? 'Nothing waiting on research.' : view === 'declined' ? 'Nothing declined.' : view === 'customers' ? 'No orders linked yet. Press Refresh to pull orders from Shopify.' : view === 'faire' ? 'No Faire orders linked yet. Press Refresh to pull orders from Shopify.' : 'No accounts here yet.'}</p>
          ) : <div className="acards">{data.accounts.map(a => (
            // The whole card opens the account (Kyle, 2026-12-05: cards, three across, to save room).
            <Link className="acard" href={`/crm/${a.id}`} key={a.id}>
              <div className="t">
                <span className="nm">{a.name}</span>
                <StagePill stage={a.stage} />
                {a.faire_customer ? <span className="pill prog">Ordered on Faire</span> : null}
                {a.needs_research ? <span className="pill wait">Needs research</span> : null}
                {a.draft_text || a.ig_text ? <span className="pill prog">{a.draft_text && a.ig_text ? 'Messages ready' : 'Message ready'}</span> : null}
                {a.stage !== 'declined' && needsContact(a) ? <span className="pill todo">Needs contact info</span> : null}
              </div>
              <div className="s">
                <span className="tx">{typeLabel(a.type)}{a.city ? ` · ${a.city}${a.region ? ', ' + a.region : ''}` : ''}{a.stage === 'declined' && a.decline_note ? ` · ${a.decline_note}` : ''}</span>
              </div>
              {a.orders_count ? <div className="s"><span className="tx">{a.orders_count} order{a.orders_count === 1 ? '' : 's'} · {usd(a.total_spent)}{a.last_order_on ? ` · last ${fmtDay(a.last_order_on)}` : ''}</span></div> : null}
              {a.stage !== 'declined' && (a.next_follow_up || !a.orders_count) && <div className="s"><span className="tx clamp2"><Due a={a} today={today} /></span></div>}
            </Link>
          ))}</div>}
        </>
      )}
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
