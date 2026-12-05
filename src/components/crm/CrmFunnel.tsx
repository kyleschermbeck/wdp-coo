'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { TYPES, TYPE_LABEL, type AccountType } from '@/lib/crm'
import { etDay } from '@/lib/dateRange'
import { GOAL, STREAMS, monthPlan, type StreamKey } from '@/lib/streams'
import { api, fmtDay } from './shared'

// CRM Funnel tab (A34, Kyle 2026-12-05, built from the mockup he approved):
// 1. Customer funnel by account type: where prospects are now, and how many customers came back.
// 2. Revenue by stream for a month, against the revenue plan's split. Orders no rule can place wait under
//    "Not sorted yet" for Kyle to file. Amounts are order subtotals before Faire's commission.

interface StageCount { type: string | null; stage: string; n: number; ready: number }
interface Order {
  shopify_id: string; name: string; date: string; month: string; subtotal: number; account_id: number | null; account: string | null
  stream: StreamKey | 'unsorted'; auto: StreamKey | 'unsorted'; filed: boolean; why: string
}
interface Data { stages: StageCount[]; orders: Order[] }

const PIPE = [['prospect', 'Prospect'], ['contacted', 'Contacted'], ['replied', 'Replied'], ['sample_visit', 'Sample or visit']] as const
const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US')
const short = (n: number) => (n >= 1000 ? `$${Math.round(n / 100) / 10}k` : usd(n))
const monthName = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const LABEL: Record<string, string> = { ...Object.fromEntries(STREAMS.map(s => [s.key, s.label])), unsorted: 'Not sorted yet' }

function Bar({ label, value, max, shown, target, gray, onClick, open }: { label: React.ReactNode; value: number; max: number; shown: React.ReactNode; target?: number; gray?: boolean; onClick?: () => void; open?: boolean }) {
  const w = max > 0 ? value / max * 100 : 0
  return (
    <div className={`fbar${onClick ? ' click' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined} aria-expanded={onClick ? !!open : undefined}>
      <span className="fl">{label}</span>
      <span className="ft">
        {value > 0 && <span className={`fb${gray ? ' gray' : ''}`} style={{ width: `${Math.max(w, 1.5)}%` }} />}
        {target ? <span className="fg" style={{ left: `calc(${target / max * 100}% - 1px)` }} title={`Target ${usd(target)}`} /> : null}
      </span>
      <span className="fv">{shown}</span>
    </div>
  )
}

export function CrmFunnel() {
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [type, setType] = useState<string>('all')
  const [thisMonth] = useState(() => etDay(Date.now()).slice(0, 7))
  const [month, setMonth] = useState(thisMonth)
  const [open, setOpen] = useState<string | null>('unsorted')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { setD(await api<Data>('/api/crm/funnel')); setErr(null) } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t) }, [load])

  const file = async (o: Order, stream: string) => {
    setBusy(o.shopify_id)
    try {
      setD(await api<Data>('/api/crm/funnel', { method: 'POST', body: JSON.stringify({ shopify_id: o.shopify_id, stream: stream === 'rule' ? null : stream }) }))
      setErr(null)
    } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }

  const types = useMemo(() => TYPES.filter(t => d?.stages.some(s => s.type === t && s.n > 0)), [d])
  const f = useMemo(() => {
    const rows = (d?.stages ?? []).filter(s => type === 'all' || s.type === type)
    const n = (st: string) => rows.filter(r => r.stage === st).reduce((a, r) => a + r.n, 0)
    const once = n('first_order'), rep = n('repeat')
    const ready = rows.filter(r => r.stage === 'first_order' || r.stage === 'repeat').reduce((a, r) => a + r.ready, 0)
    return { pipe: PIPE.map(([k]) => n(k)), ordered: once + rep, rep, ready }
  }, [d, type])

  const months = useMemo(() => {
    const set = new Set((d?.orders ?? []).map(o => o.month)); set.add(thisMonth)
    return [...set].sort().slice(-6)
  }, [d, thisMonth])
  const rev = useMemo(() => {
    const os = (d?.orders ?? []).filter(o => o.month === month)
    const plan = monthPlan(month)
    const scale = (plan ?? GOAL) / GOAL
    const rows = [...STREAMS.map(s => ({ key: s.key as string, label: s.label, target: Math.round(s.target * scale), orders: os.filter(o => o.stream === s.key) })),
      { key: 'unsorted', label: 'Not sorted yet', target: 0, orders: os.filter(o => o.stream === 'unsorted') }]
      .map(r => ({ ...r, actual: r.orders.reduce((a, o) => a + o.subtotal, 0) }))
    const total = rows.reduce((a, r) => a + r.actual, 0)
    const max = Math.max(1, ...rows.map(r => Math.max(r.actual, r.target)))
    return { rows, total, plan, max }
  }, [d, month])

  if (err && !d) return <p className="err">{err}</p>
  if (!d) return <p className="empty">Loading…</p>
  const pmax = Math.max(1, ...f.pipe)
  const goal = rev.plan ?? GOAL

  return (
    <div className="funnel">
      {err && <p className="err">{err}</p>}
      <section className="card">
        <h3 className="card-h"><span>Customer funnel</span><span className="card-a">CRM today</span></h3>
        <div className="chips" style={{ marginBottom: 12 }}>
          <button className={`chip${type === 'all' ? ' on' : ''}`} onClick={() => setType('all')}>All</button>
          {types.map(t => <button key={t} className={`chip${type === t ? ' on' : ''}`} onClick={() => setType(t)}>{TYPE_LABEL[t as AccountType]}</button>)}
        </div>
        <div className="label" style={{ marginTop: 0 }}>Winning new accounts: where each prospect is now</div>
        {PIPE.map(([k, l], i) => <Bar key={k} label={l} value={f.pipe[i]} max={pmax} shown={f.pipe[i]} />)}
        <div className="label">Keeping customers</div>
        <Bar label="Ordered" value={f.ordered} max={Math.max(1, f.ordered)} shown={f.ordered} />
        <Bar label="Reordered" value={f.rep} max={Math.max(1, f.ordered)} shown={f.ordered ? `${f.rep} · ${Math.round(f.rep / f.ordered * 100)}%` : 0} />
        {f.ready > 0 && <p className="small muted" style={{ margin: '8px 0 0' }}>{f.ready} customer{f.ready === 1 ? ' has' : 's have'} a message ready to send. <Link href="/crm?view=customers">Open customers</Link></p>}
      </section>

      <section className="card">
        <h3 className="card-h"><span>Revenue by stream</span><span className="card-a">Order subtotals, before Faire fees</span></h3>
        <div className="chips" style={{ marginBottom: 12 }}>
          {months.map(m => <button key={m} className={`chip${month === m ? ' on' : ''}`} onClick={() => setMonth(m)}>{monthName(m)}</button>)}
        </div>
        <div className="nums wide">
          <div><b>{usd(rev.total)}</b><span>{monthName(month)}</span></div>
          <div><b>{usd(goal)}</b><span>{rev.plan ? 'Plan this month' : 'March goal'}</span></div>
          <div><b>{Math.round(rev.total / goal * 100)}%</b><span>{rev.plan ? 'Of plan' : 'Of March goal'}</span></div>
        </div>
        <div className="flegend"><span><i className="sw" />Actual</span><span><i className="tk" />{rev.plan ? 'Target this month' : 'Monthly target by March'}</span><span className="muted">Tap a stream to see its orders</span></div>
        {rev.rows.map(r => r.key === 'unsorted' && r.orders.length === 0 ? null : (
          <div key={r.key}>
            <Bar label={r.key === 'unsorted' ? <span className="muted">{r.label}</span> : r.label} value={r.actual} max={rev.max} target={r.target} gray={r.key === 'unsorted'}
              shown={<>{usd(r.actual)}{r.target ? <span className="muted"> / {short(r.target)}</span> : null}</>}
              onClick={r.orders.length ? () => setOpen(open === r.key ? null : r.key) : undefined} open={open === r.key} />
            {open === r.key && r.orders.length > 0 && (
              <div className="forders">
                {r.key === 'unsorted' && <p className="small muted" style={{ margin: '0 0 6px' }}>No rule fits these. Pick a stream for each and it counts from then on.</p>}
                {r.orders.map(o => (
                  <div className="fo" key={o.shopify_id}>
                    <span className="tx">{fmtDay(o.date)} · {o.account_id ? <Link href={`/crm/${o.account_id}`}>{o.account ?? o.name}</Link> : (o.account ?? o.name)} · {usd(o.subtotal)}<span className="muted small"> · {o.why}</span></span>
                    <select className="inp" value={o.filed ? o.stream : 'rule'} disabled={busy === o.shopify_id} onChange={e => file(o, e.target.value)} aria-label={`Stream for ${o.name}`}>
                      <option value="rule">{o.auto === 'unsorted' ? 'Pick a stream' : `Rule: ${LABEL[o.auto]}`}</option>
                      {STREAMS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
