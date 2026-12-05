'use client'

import { useState } from 'react'
import { STAGE_LABEL, TYPE_LABEL, type Account, type AccountType, type Stage } from '@/lib/crm'

// Small shared pieces for the CRM screens (A34). Styles live in src/app/(cs)/cs.css.

const STAGE_TONE: Record<Stage, string> = {
  prospect: 'todo', contacted: 'prog', replied: 'wait', sample_visit: 'sample', first_order: 'done', repeat: 'done',
  not_now: 'todo', lost: 'red', declined: 'red',
}
export const StagePill = ({ stage }: { stage: Stage }) => <span className={`pill ${STAGE_TONE[stage] ?? 'todo'}`}>{STAGE_LABEL[stage] ?? stage}</span>
export const typeLabel = (t: AccountType | null) => (t ? TYPE_LABEL[t] ?? t : 'No type yet')

const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const fmtDay = (d: string | null) => (d ? fmt.format(new Date(d + 'T12:00:00Z')) : '')

/** "Due today", "3 days late" or "Dec 12" for a follow-up date. */
export function Due({ a, today }: { a: Pick<Account, 'next_follow_up' | 'follow_up_note'>; today: string }) {
  if (!a.next_follow_up) return <span className="muted">No follow-up set</span>
  const late = Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(a.next_follow_up + 'T12:00:00Z')) / 86400000)
  const when = late > 0 ? `${late} day${late === 1 ? '' : 's'} late` : late === 0 ? 'Due today' : fmtDay(a.next_follow_up)
  return <span className={late >= 0 ? 'due on' : 'due'}>{when}{a.follow_up_note ? <span className="muted"> &middot; {a.follow_up_note}</span> : null}</span>
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Request failed (${r.status})`)
  return j as T
}

export const act = (id: number, body: Record<string, unknown>) =>
  api(`/api/crm/accounts/${id}`, { method: 'POST', body: JSON.stringify(body) })

/** Buttons that fit the account's stage: what Kyle most likely did. */
export function QuickActions({ a, onDone, compact }: { a: Pick<Account, 'id' | 'stage'>; onDone: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr(null)
    try { await act(a.id, body); onDone() } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const sentLabel = a.stage === 'prospect' ? 'Sent first message' : a.stage === 'contacted' ? 'Follow-up sent' : a.stage === 'not_now' ? 'Tried again' : 'Sent'
  const sm = compact ? ' sm' : ''
  if (a.stage === 'declined' || a.stage === 'lost') return null
  return (
    <div className="acts">
      <button className={`btn dark${sm}`} disabled={!!busy} onClick={() => run('sent', { action: 'sent' })}>{busy === 'sent' ? 'Saving…' : sentLabel}</button>
      <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('replied', { action: 'replied' })}>Replied</button>
      <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('visited', { action: 'visited' })}>Visited</button>
      {a.stage !== 'not_now' && <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('not_now', { action: 'not_now' })}>Not now</button>}
      <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('snooze', { action: 'snooze', days: 3 })}>Snooze 3 days</button>
      {err && <span className="err">{err}</span>}
    </div>
  )
}
