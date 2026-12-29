'use client'

import { useState } from 'react'
import type { Account } from '@/lib/crm'
import { CHANNEL_SHORT, type Lane, type LaneKey } from '@/lib/crmLanes'
import { SuggestedMessage, fmtDay } from './shared'

// Email and Instagram side by side, each at its own step (Kyle, 2026-12-29). On a phone the two become a switcher.

const STEPS = ['First', 'Follow-up 1', 'Follow-up 2']
const daysLate = (due: string, today: string) => Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(due + 'T12:00:00Z')) / 86400000)

export function Lanes({ a, lanes, today, onDone }: { a: Account & { faire_customer?: number }; lanes: Lane[]; today: string; onDone: (r?: unknown) => void }) {
  // A date later than every waiting follow-up means Kyle pushed the shop back; the lanes follow it.
  const waiting = lanes.filter(l => l.text && l.due)
  const pushed = !!a.next_follow_up && waiting.length > 0 && waiting.every(l => a.next_follow_up! > l.due!)
  const view = lanes.map(l => {
    const name = CHANNEL_SHORT[l.channel] ?? l.channel
    const due = l.text && l.due ? (pushed ? a.next_follow_up! : l.due) : null
    const late = due ? daysLate(due, today) : null
    const status = l.text && !l.sent ? { text: 'First one to send', tone: 'prog' }
      : due ? late! > 0 ? { text: `${late} day${late === 1 ? '' : 's'} late`, tone: 'red' } : late === 0 ? { text: 'Due today', tone: 'red' } : { text: `Due ${fmtDay(due)}`, tone: 'todo' }
      : { text: `Sent ${fmtDay(l.lastSent)}`, tone: 'done' }
    const title = !l.sent ? 'First message' : `Follow-up ${l.sent}`
    return { ...l, name, status, title, folded: l.sent > 0 && late !== null && late < 0 }
  })
  // On a phone, open the one that needs doing: an unsent first message, else whatever is due soonest.
  const next = view.find(l => l.text && !l.sent) ?? [...view].filter(l => l.text && l.due).sort((x, y) => x.due!.localeCompare(y.due!))[0] ?? view[0]
  const [pick, setPick] = useState<LaneKey | null>(null)
  const on = pick ?? next.key

  return (
    <div className="lanes">
      <div className="lane-tabs">
        {view.map(l => (
          <button type="button" key={l.key} aria-pressed={on === l.key} onClick={() => setPick(l.key)}>
            <b>{l.name}</b>
            <span className={`pill ${l.status.tone}`}>{l.status.text}</span>
          </button>
        ))}
      </div>
      <div className="lane-grid">
        {view.map(l => {
          const later = l.queued.filter(q => q.n > l.sent || !l.text)
          return (
            <section key={l.key} className={`lane${on === l.key ? ' on' : ''}`} aria-label={l.name}>
              <div className="lane-h"><b>{l.name}</b><span className={`pill ${l.status.tone}`}>{l.status.text}</span></div>
              <ol className="lane-steps">
                {STEPS.map((s, i) => <li key={s} className={i < l.sent ? 'done' : i === l.sent && l.text ? 'cur' : ''}>{i < l.sent ? '✓ ' : ''}{s}</li>)}
              </ol>
              {l.text ? (
                <SuggestedMessage key={`${l.key}|${l.sent}|${l.text}`} a={a} slot={l.key === 'instagram' ? 'instagram' : undefined}
                  lane={{ title: l.title, folded: l.folded }} onDone={onDone} />
              ) : <p className="small muted lane-none">{l.sent >= 3 ? 'Both follow-ups are sent.' : 'Nothing waiting here.'}</p>}
              {later.length > 0 && (
                <details className="lane-later">
                  <summary className="small muted">Written for later ({later.length})</summary>
                  {later.map(q => <div key={q.n}><b className="small">Follow-up {q.n}</b><p className="small">{q.text}</p></div>)}
                </details>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
