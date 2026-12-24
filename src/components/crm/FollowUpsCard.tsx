'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { LOG_LABEL, type Account, type LogKind } from '@/lib/crm'
import { Due, QuickActions, StagePill, SuggestedMessage, api } from './shared'

// "Follow up today" on Today (A34): accounts due today or overdue, with one-tap marks.

type Row = Account & { last_summary: string | null; last_kind: LogKind | null }
interface Out { today: string; due: Row[]; research: number }

export function FollowUpsCard({ onCount }: { onCount?: (n: number) => void }) {
  const [d, setD] = useState<Out | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    try { setD(await api<Out>('/api/crm/follow-ups')); setErr(null) } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (d) onCount?.(d.due.length) }, [d, onCount])
  useEffect(() => { window.addEventListener('crm-changed', load); return () => window.removeEventListener('crm-changed', load) }, [load])
  return (
    <section className="card">
      <h3 className="card-h"><span>Follow up today</span><span className="card-a"><Link href="/crm">Open CRM</Link></span></h3>
      {err && <p className="err">{err}</p>}
      {!d ? <p className="empty">Loading…</p> : d.due.length === 0 ? <p className="empty">No follow-ups due today.</p> : d.due.map(a => (
        <div className="item" key={a.id}>
          <div className="t"><Link href={`/crm/${a.id}`}>{a.name}</Link><StagePill stage={a.stage} /></div>
          <div className="s"><Due a={a} today={d.today} /></div>
          {a.last_summary && <div className="s"><span className="tx clamp2">Last: {a.last_kind ? `${LOG_LABEL[a.last_kind] ?? a.last_kind}, ` : ''}{a.last_summary}</span></div>}
          <SuggestedMessage key={`${a.draft_on}|${a.draft_text}`} a={a} onDone={() => load()} compact />
          <SuggestedMessage key={`ig|${a.ig_on}|${a.ig_text}`} slot="instagram" a={a} onDone={() => load()} compact />
          <QuickActions a={a} onDone={load} compact hideSent={!!a.draft_text || !!a.ig_text} />
        </div>
      ))}
      {d && d.research > 0 && <p className="small muted" style={{ margin: '8px 0 0' }}><Link href="/crm">{d.research} prospect{d.research === 1 ? '' : 's'}</Link> you added {d.research === 1 ? 'is' : 'are'} waiting on Sal&apos;s research.</p>}
    </section>
  )
}
