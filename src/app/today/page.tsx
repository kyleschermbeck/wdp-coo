import './cs.css'
import { getCsuiteSnapshot, type CsAction, type CsPriority, type CsSnapshot } from '@/lib/csuite'

// Today: the first screen. Read only. Everything here is published from the C-Suite files by Rosemary,
// so nothing on this page can be edited. Changes go through Rosemary in the Claude chat.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Today' }

const LANE: Record<string, 'Grow' | 'Build'> = { outreach: 'Grow', sales: 'Grow', finance: 'Grow', brand: 'Build', design: 'Build', site: 'Build', tooling: 'Build' }
const STATUS: Record<CsAction['status'], [string, string]> = {
  'waiting-on-you': ['Waiting on you', 'awaiting'], 'in-progress': ['In progress', 'draft'], todo: ['To do', 'old'], blocked: ['Blocked', 'blocked'], done: ['Done', 'approved'],
}

function when(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'
}

function Ticket({ a }: { a: CsAction | null }) {
  if (!a) return null
  return <b className="tk">{a.num ? `A${a.num}` : ''}</b>
}

function ActionCard({ a, s, steps = true }: { a: CsAction; s: CsSnapshot; steps?: boolean }) {
  const [label, cls] = STATUS[a.status] ?? STATUS.todo
  const done = a.steps.filter(x => x.done).length
  const next = a.steps.find(x => !x.done)
  const owners = [a.owner, ...a.coOwners].map(o => s.names[o] ?? o).join(', ')
  return (
    <div className={`act ${a.status}`}>
      <div className="ah2">
        <span className="at2"><Ticket a={a} /> {a.title}</span>
        <span className={`pill ${cls}`}>{label}</span>
      </div>
      <p className="am">{a.kind} &middot; {owners}</p>
      {a.needs && <p className="need"><b>Needs</b> {a.needs}</p>}
      {a.steps.length > 0 && (
        <>
          <div className="prog"><span style={{ width: `${Math.round((done / a.steps.length) * 100)}%` }} /></div>
          <p className="pn">{done} of {a.steps.length} steps done{next ? <> &middot; next: {next.label}{next.owner ? ` (${s.names[next.owner] ?? next.owner})` : ''}</> : null}</p>
          {steps && (
            <details className="more">
              <summary>Show steps</summary>
              <ul className="stepl">
                {a.steps.map((x, i) => (
                  <li key={i} className={x.done ? 'done' : ''}>
                    <span className={`cb${x.done ? ' on' : ''}`} />
                    {a.num ? <span className="tk s">{a.num}.{i + 1}</span> : null}
                    <span className="tt">{x.label}</span>
                    {x.owner && <em>{s.names[x.owner] ?? x.owner}</em>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  )
}

function PriorityCard({ p, n, s }: { p: CsPriority; n?: number; s: CsSnapshot }) {
  const lane = LANE[p.lane] ?? 'Build'
  const a = p.action
  const done = a ? a.steps.filter(x => x.done).length : 0
  return (
    <div className="box prio">
      <div className="prow">{n ? <span className="pn1">{n}</span> : null}<h4>{p.title}</h4></div>
      <p className="mut">
        <span className={`lane ${lane === 'Grow' ? 'grow' : 'build'}`}>{lane}: {p.lane}</span>{' '}
        <span className="fchip" style={{ ['--hue' as string]: s.hues[p.owner] ?? '#888' }}>{s.names[p.owner] ?? p.owner}</span>
        {a ? <> <Ticket a={a} /> {a.status.replace(/-/g, ' ')} &middot; {done} of {a.steps.length} steps</> : null}
      </p>
      {p.why && <p>{p.why}</p>}
      {p.nextStep && <p><b>Next:</b> {p.nextStep}</p>}
      {p.cap && <p><b>Cap:</b> {p.cap}</p>}
    </div>
  )
}

export default async function TodayPage() {
  const res = await getCsuiteSnapshot()

  if (res.state !== 'ok') {
    const msg = {
      not_configured: 'The C-Suite connection is not set up yet.',
      empty: 'Nothing has been published yet. Ask Rosemary to publish the C-Suite status.',
      error: 'Could not read the C-Suite status just now. Try again in a minute.',
    }[res.state]
    return (
      <div className="cs"><div className="wrap">
        <h1 className="ptitle">Today</h1>
        <p className="rbanner"><b>Read only.</b> Ask Rosemary to change this.</p>
        <p className="empty">{msg}</p>
      </div></div>
    )
  }

  const s = res.snapshot
  const ageHours = (Date.now() - new Date(res.publishedAt).getTime()) / 36e5
  const waitingActions = s.actions.filter(a => a.status === 'waiting-on-you')
  const open = s.actions.filter(a => a.status !== 'done' && a.status !== 'waiting-on-you')
  const groups: [string, CsAction['status']][] = [['In progress', 'in-progress'], ['To do', 'todo'], ['Blocked', 'blocked']]
  const doneActions = s.actions.filter(a => a.status === 'done')
  const waitingCount = s.approvals.length + waitingActions.length

  return (
    <div className="cs"><div className="wrap">
      <h1 className="ptitle">Today</h1>
      <p className="sub">{new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' })}</p>
      <p className="rbanner"><b>Read only.</b> Ask Rosemary to change this. Last published {when(res.publishedAt)}.</p>
      {ageHours > 36 && (
        <p className="rbanner stale"><b>This view is {Math.round(ageHours / 24)} day{Math.round(ageHours / 24) === 1 ? '' : 's'} old.</b> Ask Rosemary to publish the latest.</p>
      )}

      {s.northStar && <div className="box northstar"><h3>This week{s.week ? `, ${s.week}` : ''}</h3><p>{s.northStar}</p></div>}

      <h3 className="sec">Waiting on you <span className={waitingCount ? 'blue' : ''}>{waitingCount}</span></h3>
      {waitingCount === 0 && <p className="empty">Nothing is waiting on you.</p>}
      {s.approvals.map((a, i) => (
        <div className="approval" key={`ap${i}`}>
          <p className="title">{a.title}</p>
          {a.why && <p className="mut">Why: {a.why}</p>}
          {a.recommended && <p><b>Recommended:</b> {a.recommended}</p>}
        </div>
      ))}
      {waitingActions.map(a => <ActionCard key={a.id} a={a} s={s} steps={false} />)}

      <h3 className="sec">Top priorities</h3>
      <div className="two">{s.priorities.map((p, i) => <PriorityCard key={p.id} p={p} n={i + 1} s={s} />)}</div>

      {s.timeboxed.length > 0 && (
        <>
          <h3 className="sec">Time-boxed (supports a priority)</h3>
          <div className="two">{s.timeboxed.map(p => <PriorityCard key={p.id} p={p} s={s} />)}</div>
        </>
      )}

      <h3 className="sec">Work <span>{open.length}</span></h3>
      {groups.map(([label, status]) => {
        const list = open.filter(a => a.status === status)
        if (!list.length) return null
        return (
          <div key={status}>
            <p className="mut" style={{ margin: '12px 0 6px', fontWeight: 600 }}>{label} ({list.length})</p>
            {list.map(a => <ActionCard key={a.id} a={a} s={s} />)}
          </div>
        )
      })}
      {open.length === 0 && <p className="empty">No open work.</p>}
      {doneActions.length > 0 && (
        <details className="more">
          <summary>{doneActions.length} done</summary>
          <ul className="plain" style={{ marginTop: 8 }}>{doneActions.map(a => <li key={a.id}><Ticket a={a} /> {a.title}</li>)}</ul>
        </details>
      )}

      <h3 className="sec">Parking lot (good ideas, not now)</h3>
      <div className="box">
        {s.parkingLot.length
          ? <ul className="plain">{s.parkingLot.map((x, i) => <li key={i}>{x.idea}{x.lane ? <span className="mut"> {x.lane}</span> : null}</li>)}</ul>
          : <p className="empty" style={{ border: 0, padding: 0 }}>Empty. Design and brand ideas that do not serve a top priority get parked here instead of started.</p>}
      </div>
    </div></div>
  )
}
