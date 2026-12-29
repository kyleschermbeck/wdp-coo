'use client'

import { useState, type ReactNode } from 'react'
import { STAGE_LABEL, type Account, type LogEntry } from '@/lib/crm'
import { fmtDay } from './shared'

// The account page's picture of where a conversation stands (Kyle, 2026-12-14): what has happened (greyed),
// where we are now, and what is planned. Planned steps mirror the follow-up rules in lib/crm.ts.

const PATH = ['prospect', 'contacted', 'replied', 'sample_visit', 'first_order', 'repeat'] as const

export function StageStrip({ a }: { a: Account }) {
  const at = (PATH as readonly string[]).indexOf(a.stage)
  return (
    <div>
      <ol className="stagebar" aria-label="Stage">
        {PATH.map((s, i) => (
          <li key={s} className={at < 0 ? '' : i < at ? 'done' : i === at ? 'cur' : ''} aria-current={i === at ? 'step' : undefined}>{STAGE_LABEL[s]}</li>
        ))}
      </ol>
      {at < 0 && <p className="small muted" style={{ margin: '4px 0 0' }}>Off the path: {a.decline_reason === 'closed' ? 'Store closed' : STAGE_LABEL[a.stage]}.</p>}
    </div>
  )
}

interface Planned { when: string; title: string; texts?: { label: string; text: string }[] }

const queued = (email: string | null, ig: string | null) =>
  [email ? { label: 'Email', text: email } : null, ig ? { label: 'Instagram', text: ig } : null].filter((x): x is { label: string; text: string } => !!x)

function planned(a: Account): Planned[] {
  const first = queued(a.fu_email_1, a.fu_ig_1)
  const second = queued(a.fu_email_2, a.fu_ig_2)
  const decide: Planned = { when: 'About a week later', title: 'Still no reply? Decide whether to move them to Not now' }
  switch (a.stage) {
    case 'prospect': return [
      { when: '5 days after you send', title: 'Follow-up 1', texts: first },
      { when: '7 days after Follow-up 1', title: 'Follow-up 2', texts: second },
      decide,
    ]
    case 'contacted': {
      if (a.follow_up_step >= 3) return [{ when: 'If you move them to Not now', title: 'Try again 90 days later' }]
      if (a.follow_up_step === 2) return [decide]
      return [
        ...(first.length ? [{ when: 'Next', title: 'Follow-up 1', texts: first }] : []),
        { when: '7 days after you send Follow-up 1', title: 'Follow-up 2', texts: second },
        decide,
      ]
    }
    case 'replied': return [
      { when: 'After a sample or visit', title: 'Follow-up email with the gift sheet, 2 days later' },
      { when: 'After a first order', title: 'Reorder note, 30 days later' },
    ]
    case 'sample_visit': return [{ when: 'After a first order', title: 'Reorder note, 30 days later' }]
    case 'first_order':
    case 'repeat': return a.kind === 'business' ? [{ when: 'After their next order', title: 'The 30-day reorder note starts again' }] : []
    case 'not_now': return [{ when: 'After you try again', title: 'Two follow-ups again, 5 days and then 7 days apart' }]
    default: return []
  }
}

/** One line that says what is happening right now. */
function headline(a: Account, today: string): { text: string; late: boolean } {
  if (a.stage === 'lost') return { text: 'Closed as lost', late: false }
  if (a.stage === 'prospect') return { text: a.needs_research && !a.draft_text && !a.ig_text ? 'Waiting on research before the first message' : 'Send the first message', late: false }
  if (!a.next_follow_up) return { text: 'Nothing scheduled. Set a date below if you want a reminder.', late: false }
  const late = Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(a.next_follow_up + 'T12:00:00Z')) / 86400000)
  const what = a.follow_up_note ?? 'Follow up'
  if (late > 0) return { text: `${late} day${late === 1 ? '' : 's'} late: ${what}`, late: true }
  if (late === 0) return { text: `Today: ${what}`, late: true }
  return { text: `Waiting. On ${fmtDay(a.next_follow_up)}: ${what}`, late: false }
}

const RECENT = 4

/** The timeline, oldest first: history, then "You are here" (the children), then what is planned. */
export function Timeline({ a, log, today, renderEntry, children, lanes, toSend }: { a: Account; log: LogEntry[]; today: string; renderEntry: (l: LogEntry) => ReactNode; children: ReactNode; lanes?: boolean; toSend?: string | null }) {
  const [all, setAll] = useState(false)
  const past = [...log].reverse()
  const hidden = all || past.length <= RECENT + 1 ? 0 : past.length - RECENT
  // With two channel lanes, the lanes show what is written and when; only the last step is left to list here.
  const now = toSend ? { text: `Still to send: the first ${toSend} message`, late: false } : headline(a, today)
  const ahead = lanes && a.follow_up_step < 3 ? [{ when: 'After both follow-ups', title: 'Still no reply? Decide whether to move them to Not now' } as Planned] : planned(a)
  return (
    <ol className="tl">
      {past.length === 0 && <li className="tl-past"><span className="small muted">Nothing has happened yet.</span></li>}
      {hidden > 0 && <li className="tl-past"><button type="button" className="linkbtn small" onClick={() => setAll(true)}>Show {hidden} earlier</button></li>}
      {past.slice(hidden).map(l => <li key={l.id} className="tl-past">{renderEntry(l)}</li>)}
      {a.stage !== 'declined' && (
        <li className={`tl-now${lanes ? ' two' : ''}`} aria-current="step">
          <div className="tl-box">
            <div className="tl-tag">You are here</div>
            <div className={`tl-head${now.late ? ' late' : ''}`}>{now.text}</div>
            {children}
          </div>
        </li>
      )}
      {ahead.map(p => (
        <li key={p.title} className="tl-next">
          <div className="tl-when">{p.when}</div>
          <div>{p.title}</div>
          {p.texts && p.texts.length > 0 ? (
            <details>
              <summary className="small muted">Read the message written for this</summary>
              {p.texts.map(t => <div key={t.label}><b className="small">{t.label}</b><p className="small" style={{ whiteSpace: 'pre-wrap', margin: '2px 0 8px' }}>{t.text}</p></div>)}
            </details>
          ) : p.texts ? <div className="small muted">No message written yet.</div> : null}
        </li>
      ))}
    </ol>
  )
}
