'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { AGENT_NAME as FIRST, LOG_KINDS, LOG_LABEL, STAGES, STAGE_LABEL, TYPES, TYPE_LABEL, needsContact, type Account, type LogEntry, type Person } from '@/lib/crm'
import { etDay } from '@/lib/dateRange'
import { AccountTasks, tasksFor, type TaskRef } from './AccountTasks'
import { CreateTask, type TaskEpic } from './CreateTask'
import { StageStrip, Timeline } from './Journey'
import { QuickActions, StagePill, SuggestedMessage, act, api, fmtDay, typeLabel } from './shared'
import { Lanes } from './Lanes'
import { CHANNEL_SHORT, lanesFor } from '@/lib/crmLanes'

// One account (A34): the conversation as a timeline (past, now, planned), then contact details, why and people.

interface OrderOut { shopify_id: string; order_number: number | null; created_at: string; total: number | null; financial_status: string | null; fulfillment_status: string | null; faire: boolean; items: { title: string; quantity: number }[] }
interface Totals { orders: number; spent: number; avg: number; units: number; first: string | null; last: string | null }
interface Out { account: Account; people: Person[]; log: LogEntry[]; orders?: OrderOut[]; totals?: Totals }
const who = (by: string) => (by === 'kyle' ? 'You' : by === 'system' ? 'Automatic' : FIRST[by] ?? by)
const link = (v: string | null, kind: 'web' | 'ig' | 'mail' | 'tel') => {
  if (!v) return <span className="muted">Not found yet</span>
  const href = kind === 'web' ? (/^https?:\/\//.test(v) ? v : `https://${v}`) : kind === 'ig' ? `https://instagram.com/${v.replace(/^@/, '')}` : kind === 'mail' ? `mailto:${v}` : `tel:${v}`
  return <a href={href} target={kind === 'web' || kind === 'ig' ? '_blank' : undefined} rel="noreferrer">{v}</a>
}

export function CrmAccount({ id, epics = [], tasks = [] }: { id: number; epics?: TaskEpic[]; tasks?: TaskRef[] }) {
  const router = useRouter()
  const [d, setD] = useState<Out | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [declining, setDeclining] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [closing, setClosing] = useState(false)
  const [today] = useState(() => etDay(Date.now()))

  const load = useCallback(async () => {
    try { setD(await api<Out>(`/api/crm/accounts/${id}`)); setErr(null) } catch (e) { setErr((e as Error).message) }
  }, [id])
  useEffect(() => { load() }, [load])

  if (err && !d) return <p className="err">{err} <Link href="/crm">Back to the CRM</Link></p>
  if (!d) return <p className="empty">Loading…</p>
  const a = d.account
  const lanes = lanesFor(a, d.log)
  // A first message still waiting on one channel after the other has gone out.
  const unsent = lanes && a.stage === 'contacted' ? lanes.find(l => l.text && !l.sent) : null
  const toSend = unsent ? CHANNEL_SHORT[unsent.channel] ?? unsent.channel : null

  const patch = async (body: Record<string, unknown>) => {
    try { const r = await api<Out>(`/api/crm/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }); setD(prev => ({ ...prev, ...r })); setErr(null) } catch (e) { setErr((e as Error).message) }
  }
  const doAct = async (body: Record<string, unknown>) => {
    try { const r = await act(id, body) as Out; setD(prev => ({ ...prev, ...r })); setErr(null) } catch (e) { setErr((e as Error).message) }
  }
  const remove = async (reason: string) => {
    try { await api(`/api/crm/accounts/${id}`, { method: 'DELETE', body: JSON.stringify({ reason }) }); router.push('/crm') } catch (e) { setErr((e as Error).message) }
  }
  return (
    <>
      <div className="crm-h">
        <Link href="/crm" className="muted small">← CRM</Link>
        <h2>{a.name}</h2>
        <div className="chips">
          <StagePill stage={a.stage} closed={a.decline_reason === 'closed'} />
          <span className="pill todo">{typeLabel(a.type)}</span>
          {a.needs_research ? <span className="pill wait">Needs research</span> : null}
          <span className="muted small">{a.added_by === 'system' ? 'Added from Shopify orders' : `Added by ${who(a.added_by)}`}{a.city ? ` · ${a.city}${a.region ? ', ' + a.region : ''}` : ''}</span>
        </div>
        <CreateTask shop={a.name} epics={epics} followUp={a.next_follow_up} today={today} onNote={note => doAct({ action: 'log', kind: 'note', note })} />
      </div>
      {err && <p className="err">{err}</p>}

      {a.stage === 'declined' && (
        <div className="card warnc">
          <b>{a.decline_reason === 'closed' ? 'This store is closed' : 'You declined this prospect'}{a.decline_note ? ': ' : '.'}</b>{a.decline_note}
          <p className="small muted" style={{ margin: '4px 0 0' }}>Agents can see it and will not suggest it again.</p>
          <div className="acts"><button className="btn sm" onClick={() => doAct({ action: 'stage', stage: 'prospect', note: a.decline_reason === 'closed' ? 'Marked open again.' : 'Decline undone.' })}>{a.decline_reason === 'closed' ? 'It is open after all' : 'Undo decline'}</button></div>
        </div>
      )}

      <div className={`cols${lanes ? ' wide' : ''}`}>
        <div>
          <section className="card">
            <h3 className="card-h"><span>Conversation</span><span className="card-a">{d.log.length} so far</span></h3>
            <StageStrip a={a} />
            <Timeline a={a} log={d.log} today={today} lanes={!!lanes} toSend={toSend} renderEntry={l => (
              <LogRow l={l} byName={who(l.by)} onSave={(note, on) => doAct({ action: 'edit_log', log_id: l.id, note, on })} onDelete={() => doAct({ action: 'delete_log', log_id: l.id })} />
            )}>
              {lanes ? <Lanes a={a} lanes={lanes} today={today} onDone={r => r ? setD(prev => ({ ...prev, ...(r as Out) })) : load()} /> : <>
                <SuggestedMessage key={`${a.draft_on}|${a.draft_text}`} a={a} onDone={r => r ? setD(prev => ({ ...prev, ...(r as Out) })) : load()} />
                <SuggestedMessage key={`ig|${a.ig_on}|${a.ig_text}`} slot="instagram" a={a} onDone={r => r ? setD(prev => ({ ...prev, ...(r as Out) })) : load()} />
              </>}
              <QuickActions a={a} onDone={load} hideSent={!!a.draft_text || !!a.ig_text} />
              <details className="tl-more">
                <summary className="small muted">Change the date or stage</summary>
                <FollowUpEdit key={`${a.next_follow_up}|${a.follow_up_note}`} a={a} onSave={patch} />
                <div className="frm row">
                  <label>Stage
                    <select className="inp" value={a.stage} onChange={e => doAct({ action: 'stage', stage: e.target.value })}>
                      {STAGES.filter(s => s !== 'declined').map(s => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
                    </select>
                  </label>
                </div>
              </details>
            </Timeline>
            <details className="tl-more">
              <summary className="small muted">Add something that happened</summary>
              <LogForm onAdd={b => doAct({ action: 'log', ...b })} today={today} />
            </details>
          </section>
        </div>

        <div>
          <AccountTasks shop={a.name} tasks={tasksFor(a.name, d.log, tasks)} />

          {d.orders && d.orders.length > 0 && d.totals && <Orders orders={d.orders} totals={d.totals} />}

          <ContactCard key={`${a.website}|${a.instagram}|${a.email}|${a.phone}`} a={a} onSave={patch} />

          <section className="card">
            <h3 className="card-h"><span>Why this account</span><button className="btn sm" onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit details'}</button></h3>
            {editing ? <EditDetails a={a} onSave={async b => { await patch(b); setEditing(false) }} /> : (
              <>
                <div className="label">Why this prospect</div><p className="pre">{a.why_prospect || <span className="muted">{a.needs_research ? 'Sal fills this in at the next run.' : 'Not written yet.'}</span>}</p>
                <div className="label">Why it should convert</div><p className="pre">{a.why_convert || <span className="muted">Not written yet.</span>}</p>
                {a.first_step && <><div className="label">Suggested first step</div><p className="pre">{a.first_step}</p></>}
                {a.sources && <><div className="label">Sources</div><p className="pre small"><Linked text={a.sources} /></p></>}
              </>
            )}
          </section>

          <section className="card">
            <h3 className="card-h"><span>People</span><span className="card-a">{d.people.length}</span></h3>
            {d.people.length === 0 && <p className="empty">No one listed yet.</p>}
            {d.people.map(p => (
              <div className="item" key={p.id}>
                <div className="t"><span>{p.name}</span>{p.role && <span className="muted small">{p.role}</span>}
                  <button className="icon" style={{ marginLeft: 'auto' }} title="Remove" onClick={() => doAct({ action: 'remove_person', person_id: p.id })}>✕</button></div>
                <div className="s"><span className="tx">{[p.email, p.phone, p.instagram].filter(Boolean).join(' · ') || 'No contact details'}{p.source ? <> · <span className="muted">source: {p.source}</span></> : null}</span></div>
              </div>
            ))}
            <PersonForm onAdd={person => doAct({ action: 'add_person', person })} />
          </section>

          <EmailActivity emails={[a.email, ...d.people.map(p => p.email)].filter((e): e is string => !!e)} />

          <section className="card">
            <h3 className="card-h"><span>Remove</span></h3>
            {a.stage !== 'declined' && (declining
              ? <DeclineForm prospect={a.stage === 'prospect'} onCancel={() => setDeclining(false)} onDecline={async b => { await doAct({ action: 'decline', ...b }); setDeclining(false) }} today={today} />
              : <>
                  <p className="small muted" style={{ marginTop: 0 }}>Decline keeps the record, so agents never suggest it again.</p>
                  <div className="acts"><button className="btn" onClick={() => setDeclining(true)}>{a.stage === 'prospect' ? 'Decline this prospect' : 'Not a fit (decline)'}</button></div>
                </>)}
            {a.stage !== 'declined' && (closing
              ? (
                <form className="frm" onSubmit={async e => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get('note') ?? '').trim(); await doAct({ action: 'decline', reason: 'closed', note }); setClosing(false) }}>
                  <label>Note (optional)<input className="inp" name="note" placeholder="e.g. permanently closed" autoFocus /></label>
                  <div className="acts"><button className="btn dark">Mark as closed</button><button type="button" className="btn" onClick={() => setClosing(false)}>Cancel</button></div>
                </form>
              )
              : <>
                  <p className="small muted">For a shop that has shut down. It keeps the record and stops all messages.</p>
                  <div className="acts"><button className="btn" onClick={() => setClosing(true)}>Store is closed</button></div>
                </>)}
            <p className="small muted">Delete is for mistakes and duplicates only. It asks for a reason, so the agents learn from it.</p>
            {deleting
              ? <ReasonForm label="Why delete it?" submit="Delete for good" danger onCancel={() => setDeleting(false)} onSubmit={remove} />
              : <div className="acts"><button className="btn sm danger" onClick={() => setDeleting(true)}>Delete for good</button></div>}
          </section>
        </div>
      </div>
    </>
  )
}

function FollowUpEdit({ a, onSave }: { a: Account; onSave: (b: Record<string, unknown>) => void }) {
  const [date, setDate] = useState(a.next_follow_up ?? '')
  const [note, setNote] = useState(a.follow_up_note ?? '')
  const changed = date !== (a.next_follow_up ?? '') || note !== (a.follow_up_note ?? '')
  return (
    <form className="frm row" onSubmit={e => { e.preventDefault(); onSave({ next_follow_up: date || null, follow_up_note: note || null }) }}>
      <label>Follow up on<input type="date" className="inp" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="grow">What to do<input className="inp" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. call back after the holidays" /></label>
      {changed && <button className="btn sm dark">Save</button>}
    </form>
  )
}

const CONTACTS = [
  { k: 'website', label: 'Website', kind: 'web', ph: 'shopname.com' }, { k: 'instagram', label: 'Instagram', kind: 'ig', ph: '@handle' },
  { k: 'email', label: 'Email', kind: 'mail', ph: 'buyer@shop.com' }, { k: 'phone', label: 'Phone', kind: 'tel', ph: '919-555-0100' },
] as const

// Contact details, editable in place. When nothing is on file the card is tagged and the form opens with one tap
// (Kyle, 2026-12-05: he'll add what he has for the stores Sal couldn't find).
function ContactCard({ a, onSave }: { a: Account; onSave: (b: Record<string, unknown>) => Promise<void> }) {
  const missing = needsContact(a)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(CONTACTS.map(c => [c.k, a[c.k] ?? ''])))
  return (
    <section className="card">
      <h3 className="card-h">
        <span>Contact details</span>
        <button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Close' : missing ? 'Add' : 'Edit'}</button>
      </h3>
      {open ? (
        <form className="frm" onSubmit={async e => { e.preventDefault(); setBusy(true); await onSave(f); setBusy(false); setOpen(false) }}>
          {CONTACTS.map(c => <label key={c.k}>{c.label}<input className="inp" value={f[c.k]} placeholder={c.ph} onChange={e => setF({ ...f, [c.k]: e.target.value })} /></label>)}
          <div className="acts"><button className="btn dark" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
        </form>
      ) : (
        <>
          {CONTACTS.map(c => <div className="kv" key={c.k}><span>{c.label}</span>{link(a[c.k], c.kind)}</div>)}
          {missing && <p className="small muted" style={{ margin: '6px 0 0' }}>Needs contact info: nothing public turned up. Tap Add to fill in what you have.</p>}
        </>
      )}
    </section>
  )
}

const FIELDS: { k: keyof Account; label: string; area?: boolean }[] = [
  { k: 'name', label: 'Name' }, { k: 'city', label: 'City' }, { k: 'region', label: 'State' },
  { k: 'website', label: 'Website' }, { k: 'instagram', label: 'Instagram' }, { k: 'email', label: 'Email' }, { k: 'phone', label: 'Phone' },
  { k: 'why_prospect', label: 'Why this prospect', area: true }, { k: 'why_convert', label: 'Why it should convert', area: true },
  { k: 'first_step', label: 'Suggested first step', area: true }, { k: 'sources', label: 'Sources', area: true },
]

function EditDetails({ a, onSave }: { a: Account; onSave: (b: Record<string, unknown>) => Promise<void> }) {
  const [f, setF] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(FIELDS.map(x => [x.k, String(a[x.k] ?? '')])), type: a.type ?? '', kind: a.kind,
  }))
  const [busy, setBusy] = useState(false)
  return (
    <form className="frm" onSubmit={async e => { e.preventDefault(); setBusy(true); await onSave(f); setBusy(false) }}>
      <div className="two">
        <label>Type<select className="inp" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="">Not set</option>{TYPES.map(t => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
        <label>Business or person<select className="inp" value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="business">Business</option><option value="person">Person</option></select></label>
      </div>
      {FIELDS.map(x => (
        <label key={x.k}>{x.label}{x.area
          ? <textarea className="inp" rows={3} value={f[x.k]} onChange={e => setF({ ...f, [x.k]: e.target.value })} />
          : <input className="inp" value={f[x.k]} onChange={e => setF({ ...f, [x.k]: e.target.value })} />}</label>
      ))}
      <div className="acts"><button className="btn dark" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  )
}

function LogRow({ l, byName, onSave, onDelete }: { l: LogEntry; byName: string; onSave: (note: string, on: string) => Promise<void>; onDelete: () => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [open, setOpen] = useState(false)
  const long = l.summary.length > 140 || l.summary.includes('\n')
  const [note, setNote] = useState(l.summary)
  const [on, setOn] = useState(l.occurred_on)
  const [busy, setBusy] = useState(false)
  if (!editing) {
    return (
      <div className="ev">
        <span className="tm">{fmtDay(l.occurred_on)}</span>
        <span className="tx"><b>{LOG_LABEL[l.kind] ?? l.kind}</b> <span className="muted small">({byName}{l.edited_at ? ', edited' : ''})</span>
          <span className={long && !open ? 'clamp2' : undefined} style={{ display: long && !open ? undefined : 'block', whiteSpace: long && open ? 'pre-wrap' : undefined }}><TaskLink text={l.summary} /></span>
          {long && <><button type="button" className="linkbtn small" onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show all'}</button>{' '}</>}
          <button type="button" className="linkbtn small" onClick={() => { setNote(l.summary); setOn(l.occurred_on); setEditing(true) }}>Edit</button>{' '}
          {l.kind !== 'order' && (confirming ? (
            <span className="small">Delete this entry?{' '}
              <button type="button" className="linkbtn small" disabled={busy} onClick={async () => { setBusy(true); try { await onDelete() } finally { setBusy(false); setConfirming(false) } }}>{busy ? 'Deleting' : 'Yes, delete'}</button>{' '}
              <button type="button" className="linkbtn small" onClick={() => setConfirming(false)}>Keep</button>
            </span>
          ) : <button type="button" className="linkbtn small" onClick={() => setConfirming(true)}>Delete</button>)}</span>
      </div>
    )
  }
  return (
    <form className="ev frm" style={{ display: 'block' }} onSubmit={async e => { e.preventDefault(); if (!note.trim()) return; setBusy(true); try { await onSave(note, on); setEditing(false) } finally { setBusy(false) } }}>
      <div className="small muted" style={{ marginBottom: 4 }}><b>{LOG_LABEL[l.kind] ?? l.kind}</b></div>
      <textarea className="inp" rows={4} value={note} onChange={e => setNote(e.target.value)} maxLength={4000} autoFocus />
      <div className="frm row" style={{ marginTop: 6 }}>
        <label>When<input type="date" className="inp" value={on} onChange={e => setOn(e.target.value)} /></label>
        <button className="btn sm dark" disabled={busy || !note.trim()}>{busy ? 'Saving' : 'Save'}</button>
        <button type="button" className="btn sm" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </form>
  )
}

function LogForm({ onAdd, today }: { onAdd: (b: { kind: string; note: string; on: string }) => Promise<void>; today: string }) {
  const [kind, setKind] = useState('note')
  const [note, setNote] = useState('')
  const [on, setOn] = useState(today)
  const [busy, setBusy] = useState(false)
  return (
    <form className="frm row" onSubmit={async e => { e.preventDefault(); if (!note.trim()) return; setBusy(true); await onAdd({ kind, note, on }); setNote(''); setBusy(false) }}>
      <label>What<select className="inp" value={kind} onChange={e => setKind(e.target.value)}>
        {LOG_KINDS.filter(k => !['stage', 'research', 'order', 'follow_up'].includes(k)).map(k => <option key={k} value={k}>{LOG_LABEL[k]}</option>)}
      </select></label>
      <label>When<input type="date" className="inp" value={on} onChange={e => setOn(e.target.value)} /></label>
      <label className="grow">What happened<input className="inp" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. owner loved House Seasoning, wants a price sheet" /></label>
      <button className="btn sm dark" disabled={busy || !note.trim()}>Add</button>
    </form>
  )
}

function PersonForm({ onAdd }: { onAdd: (p: Record<string, string>) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState({ name: '', role: '', email: '', phone: '', instagram: '' })
  if (!open) return <div className="acts"><button className="btn sm" onClick={() => setOpen(true)}>Add a person</button></div>
  return (
    <form className="frm" onSubmit={async e => { e.preventDefault(); if (!p.name.trim()) return; await onAdd(p); setP({ name: '', role: '', email: '', phone: '', instagram: '' }); setOpen(false) }}>
      <div className="two">
        <label>Name<input className="inp" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} autoFocus /></label>
        <label>Role<input className="inp" value={p.role} onChange={e => setP({ ...p, role: e.target.value })} placeholder="owner, buyer…" /></label>
        <label>Email<input className="inp" value={p.email} onChange={e => setP({ ...p, email: e.target.value })} /></label>
        <label>Phone<input className="inp" value={p.phone} onChange={e => setP({ ...p, phone: e.target.value })} /></label>
      </div>
      <label>Instagram<input className="inp" value={p.instagram} onChange={e => setP({ ...p, instagram: e.target.value })} /></label>
      <div className="acts"><button className="btn sm dark">Add</button><button type="button" className="btn sm" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  )
}

const WHY_CHIPS = ['Wrong type of shop', 'Too big or a chain', 'Competes with us', 'Out of our area', 'Already stocks something similar', 'No good way to reach them']

function ReasonForm({ label, submit, danger, onSubmit, onCancel }: { label: string; submit: string; danger?: boolean; onSubmit: (reason: string) => Promise<void>; onCancel: () => void }) {
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  const chips = ['Duplicate', 'Added by mistake', ...WHY_CHIPS]
  return (
    <form className="frm" onSubmit={async e => { e.preventDefault(); if (why.trim().length < 3) return; setBusy(true); await onSubmit(why.trim()); setBusy(false) }}>
      <div className="chips">{chips.map(c => <button type="button" key={c} className={`chip${why.startsWith(c) ? ' on' : ''}`} onClick={() => setWhy(c + ': ')}>{c}</button>)}</div>
      <label>{label}<input className="inp" value={why} onChange={e => setWhy(e.target.value)} placeholder="a few words, so the agents learn from it" /></label>
      <div className="acts"><button className={`btn${danger ? ' danger' : ' dark'}`} disabled={busy || why.trim().length < 3}>{busy ? 'Saving…' : submit}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  )
}

function DeclineForm({ prospect, onDecline, onCancel, today }: { prospect: boolean; onDecline: (b: Record<string, string>) => Promise<void>; onCancel: () => void; today: string }) {
  // "Already reached out" only makes sense before a first message is logged.
  const [reason, setReason] = useState<'already_contacted' | 'not_a_fit' | ''>(prospect ? '' : 'not_a_fit')
  const [how, setHow] = useState('email')
  const [on, setOn] = useState(today)
  const [note, setNote] = useState('')
  return (
    <form className="frm" onSubmit={async e => { e.preventDefault(); if (!reason) return; await onDecline(reason === 'already_contacted' ? { reason, how, on, note } : { reason, note }) }}>
      <div className="chips">
        {prospect && <button type="button" className={`chip${reason === 'already_contacted' ? ' on' : ''}`} onClick={() => setReason('already_contacted')}>I already reached out</button>}
        <button type="button" className={`chip${reason === 'not_a_fit' ? ' on' : ''}`} onClick={() => setReason('not_a_fit')}>Not a fit</button>
      </div>
      {reason === 'already_contacted' && (
        <>
          <p className="small muted" style={{ margin: '4px 0' }}>It moves to Contacted and the follow-up dates start from the day you reached out.</p>
          <div className="two">
            <label>How<select className="inp" value={how} onChange={e => setHow(e.target.value)}>
              <option value="email">Email</option><option value="visit">Visit</option><option value="call">Call</option><option value="faire_message">Faire message</option><option value="instagram">Instagram DM</option><option value="text">Text</option>
            </select></label>
            <label>When<input type="date" className="inp" value={on} onChange={e => setOn(e.target.value)} /></label>
          </div>
        </>
      )}
      {reason === 'not_a_fit' && (
        <>
          <p className="small muted" style={{ margin: '4px 0' }}>It moves to Declined. The agents read your reason and will not suggest it, or shops like it, again.</p>
          <div className="chips">{WHY_CHIPS.map(c => <button type="button" key={c} className={`chip${note.startsWith(c) ? ' on' : ''}`} onClick={() => setNote(c + ': ')}>{c}</button>)}</div>
        </>
      )}
      {reason && <label>{reason === 'not_a_fit' ? 'Why (required)' : 'Note'}<input className="inp" value={note} onChange={e => setNote(e.target.value)} placeholder={reason === 'not_a_fit' ? 'a few words on why it is not a fit' : 'optional'} /></label>}
      <div className="acts"><button className="btn dark" disabled={!reason || (reason === 'not_a_fit' && note.trim().length < 3)}>Save</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  )
}

/** A log note about a task ("Task A58 added: …") links to its ticket. */
function TaskLink({ text }: { text: string }) {
  const m = /^Task A(\d+)/.exec(text)
  return m ? <><Link href={`/work/${m[1]}`} style={{ textDecoration: 'underline' }}>{m[0]}</Link>{text.slice(m[0].length)}</> : <>{text}</>
}

/** Shows text with any web addresses as links (sources are usually URLs). */
function Linked({ text }: { text: string }) {
  return <>{text.split(/(https?:\/\/[^\s;,)]+)/g).map((part, i) => /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part)}</>
}

const usd = (n: number | null) => (n === null ? '' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' }))

/** What the Contacts page used to show: orders, money and dates for this account. */
function Orders({ orders, totals }: { orders: OrderOut[]; totals: Totals }) {
  const [all, setAll] = useState(false)
  const shown = all ? orders : orders.slice(0, 5)
  return (
    <section className="card">
      <h3 className="card-h"><span>Orders</span><span className="card-a">{totals.orders}</span></h3>
      <div className="nums">
        <div><b>{usd(totals.spent)}</b><span>Total spent</span></div>
        <div><b>{usd(totals.avg)}</b><span>Average order</span></div>
        <div><b>{totals.units}</b><span>Units</span></div>
        <div><b>{fmtDay(totals.first)}</b><span>First order</span></div>
      </div>
      {shown.map(o => {
        const off = ['voided', 'refunded'].includes((o.financial_status ?? '').toLowerCase())
        return (
          <div className="item" key={o.shopify_id}>
            <div className="t"><span className={off ? 'strike' : ''}>#{o.order_number} · {usd(o.total)}</span>{o.faire && <span className="pill todo">Faire</span>}
              <span className="muted small" style={{ marginLeft: 'auto' }}>{fmtDay(o.created_at.slice(0, 10))}</span></div>
            <div className="s"><span className="tx">{o.items.map(i => `${i.title} × ${i.quantity}`).join(', ') || 'No items listed'}</span></div>
            <div className="s"><span className="tx">{[o.financial_status, o.fulfillment_status ?? 'unfulfilled'].filter(Boolean).join(' · ')}</span></div>
          </div>
        )
      })}
      {orders.length > 5 && <div className="acts"><button className="btn sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${orders.length}`}</button></div>}
    </section>
  )
}

interface KEvent { id: string; datetime: string; metric: string; properties: Record<string, unknown> }
const METRIC: Record<string, string> = { 'Received Email': 'Got an email', 'Opened Email': 'Opened an email', 'Clicked Email': 'Clicked a link', 'Placed Order': 'Placed an order', 'Unsubscribed': 'Unsubscribed', 'Subscribed to List': 'Subscribed' }

/** Klaviyo email activity for the account's email addresses (read only, loaded when opened). */
function EmailActivity({ emails }: { emails: string[] }) {
  const [events, setEvents] = useState<(KEvent & { email: string })[] | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!emails.length) return null
  const load = async () => {
    setOpen(true); setBusy(true)
    const out: (KEvent & { email: string })[] = []
    for (const e of [...new Set(emails.map(x => x.toLowerCase()))].slice(0, 5)) {
      try { const r = await api<{ events?: KEvent[] }>(`/api/klaviyo/events?email=${encodeURIComponent(e)}`); out.push(...(r.events ?? []).map(x => ({ ...x, email: e }))) } catch { /* Klaviyo not set up or no profile */ }
    }
    out.sort((x, y) => y.datetime.localeCompare(x.datetime))
    setEvents(out); setBusy(false)
  }
  return (
    <section className="card">
      <h3 className="card-h"><span>Email activity</span><span className="card-a">Klaviyo</span></h3>
      {!open ? <div className="acts" style={{ marginTop: 0 }}><button className="btn sm" onClick={load}>Show email opens and clicks</button></div>
        : busy ? <p className="empty">Loading from Klaviyo…</p>
        : !events?.length ? <p className="empty">No Klaviyo activity for this email.</p>
        : events.slice(0, 30).map(e => {
          const subj = typeof e.properties?.Subject === 'string' ? e.properties.Subject as string : typeof e.properties?.['Campaign Name'] === 'string' ? e.properties['Campaign Name'] as string : ''
          return <div className="ev" key={e.id}><span className="tm">{fmtDay(e.datetime.slice(0, 10))}</span><span className="tx"><b>{METRIC[e.metric] ?? e.metric}</b>{subj ? ` · ${subj}` : ''}</span></div>
        })}
    </section>
  )
}
