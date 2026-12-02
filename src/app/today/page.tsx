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
const firstName = (n: string) => n.split(' (')[0]
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)

function when(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'
}

const Tk = ({ n }: { n: number | null }) => (n ? <b className="tk">A{n}</b> : null)

/** One line per item. Tap to open the steps and details. Steps and details stay hidden until opened. */
function Row({ a, s, showNeeds = false }: { a: CsAction; s: CsSnapshot; showNeeds?: boolean }) {
  const [label, cls] = STATUS[a.status] ?? STATUS.todo
  const done = a.steps.filter(x => x.done).length
  const next = a.steps.find(x => !x.done)
  const owners = [a.owner, ...a.coOwners].map(o => firstName(s.names[o] ?? o)).join(', ')
  return (
    <details className={`row ${a.status}`}>
      <summary>
        <span className="rl">
          <Tk n={a.num} /> <span className="rt">{a.title}</span>
          {showNeeds && a.needs && <span className="rn">{a.needs}</span>}
        </span>
        <span className="rr">
          {a.steps.length > 0 && <span className="rc">{done}/{a.steps.length}</span>}
          <span className={`pill ${cls}`}>{label}</span>
        </span>
      </summary>
      <div className="rb">
        <p className="am">{a.kind} &middot; {owners}</p>
        {!showNeeds && a.needs && <p className="need"><b>Needs</b> {a.needs}</p>}
        {a.steps.length > 0 && (
          <ul className="stepl">
            {a.steps.map((x, i) => (
              <li key={i} className={x.done ? 'done' : ''}>
                <span className={`cb${x.done ? ' on' : ''}`} />
                {a.num ? <span className="tk s">{a.num}.{i + 1}</span> : null}
                <span className="tt">{x.label}</span>
                {x.owner && <em>{firstName(s.names[x.owner] ?? x.owner)}</em>}
              </li>
            ))}
          </ul>
        )}
        {next && <p className="pn">Next: {next.label}</p>}
        {a.attachments && a.attachments.length > 0 && <p className="pn"><b>Attached:</b> {a.attachments.map(x => x.title).join(' · ')}</p>}
      </div>
    </details>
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
        <span className="fchip" style={{ ['--hue' as string]: s.hues[p.owner] ?? '#888' }}>{firstName(s.names[p.owner] ?? p.owner)}</span>
        {a ? <> <Tk n={a.num} /> {done}/{a.steps.length}</> : null}
      </p>
      {p.nextStep && <p className="nx"><b>Next:</b> {p.nextStep}</p>}
      {(p.why || p.cap) && (
        <details className="more">
          <summary>Details</summary>
          {p.why && <p>{p.why}</p>}
          {p.cap && <p><b>Cap:</b> {p.cap}</p>}
        </details>
      )}
    </div>
  )
}

export default async function TodayPage() {
  const res = await getCsuiteSnapshot()

  if (res.state !== 'ok') {
    const msg = {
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
  const openAll = s.actions.filter(a => a.status !== 'done')
  const doneActions = s.actions.filter(a => a.status === 'done')
  const waitingCount = s.approvals.length + waitingActions.length
  const decisions = (s.decisions ?? []).slice(0, 5)

  return (
    <div className="cs"><div className="wrap">
      <h1 className="ptitle">Today</h1>
      <p className="sub">{new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' })} &middot; <b>Read only.</b> Ask Rosemary to change this. Published {when(res.publishedAt)}.</p>
      {ageHours > 36 && (
        <p className="rbanner stale"><b>This view is {Math.round(ageHours / 24)} day{Math.round(ageHours / 24) === 1 ? '' : 's'} old.</b> Ask Rosemary to publish the latest.</p>
      )}

      {s.northStar && <p className="north">{s.northStar}</p>}

      <h3 className="sec">Waiting on you <span className={waitingCount ? 'blue' : ''}>{waitingCount}</span></h3>
      {waitingCount === 0 && <p className="empty">Nothing is waiting on you.</p>}
      <div className="list">
        {s.approvals.map((a, i) => (
          <details className="row waiting-on-you" key={`ap${i}`}>
            <summary><span className="rl"><span className="rt">{clip(a.title, 110)}</span></span><span className="rr"><span className="pill awaiting">Approval</span></span></summary>
            <div className="rb">
              {a.why && <p className="mut">Why: {a.why}</p>}
              {a.recommended && <p><b>Recommended:</b> {a.recommended}</p>}
            </div>
          </details>
        ))}
        {waitingActions.map(a => <Row key={a.id} a={a} s={s} showNeeds />)}
      </div>

      <h3 className="sec">Top priorities</h3>
      <div className="two">{s.priorities.map((p, i) => <PriorityCard key={p.id} p={p} n={i + 1} s={s} />)}</div>

      <h3 className="sec">Work <span>{openAll.length}</span></h3>
      {(s.epics ?? []).map(e => {
        const all = s.actions.filter(a => a.epic === e.num)
        const live = all.filter(a => a.status !== 'done')
        if (!all.length) return null
        const steps = all.reduce((n, a) => n + a.steps.length, 0)
        const done = all.reduce((n, a) => n + a.steps.filter(x => x.done).length, 0)
        return (
          <details className="epic" key={e.id} open={live.length > 0}>
            <summary>
              <span className="rl"><b className="tk">{e.id}</b> <span className="rt">{e.title}</span> <span className="mut">{firstName(s.names[e.owner] ?? e.owner)}</span></span>
              <span className="rr"><span className="rc">{live.length} open{steps ? ` · ${done}/${steps} steps` : ''}</span></span>
            </summary>
            {steps > 0 && <div className="prog"><span style={{ width: `${Math.round((done / steps) * 100)}%` }} /></div>}
            <div className="list" style={{ marginTop: 8 }}>{live.length ? live.map(a => <Row key={a.id} a={a} s={s} />) : <p className="empty">All done.</p>}</div>
          </details>
        )
      })}
      {openAll.length === 0 && <p className="empty">No open work.</p>}
      {doneActions.length > 0 && (
        <details className="more">
          <summary>{doneActions.length} done</summary>
          <ul className="plain" style={{ marginTop: 8 }}>{doneActions.map(a => <li key={a.id}><Tk n={a.num} /> {a.title}</li>)}</ul>
        </details>
      )}

      {s.timeboxed.length > 0 && (
        <details className="more">
          <summary>Time-boxed ({s.timeboxed.length})</summary>
          <div className="two" style={{ marginTop: 8 }}>{s.timeboxed.map(p => <PriorityCard key={p.id} p={p} s={s} />)}</div>
        </details>
      )}

      {decisions.length > 0 && (
        <>
          <h3 className="sec">Recently decided</h3>
          <ul className="dec">
            {decisions.map((d, i) => <li key={i}><span className="mut">{d.date.slice(5)}</span> {clip(d.decision, 130)} <span className="mut">{d.owner}</span></li>)}
          </ul>
        </>
      )}

      {s.parkingLot.length > 0 && (
        <details className="more">
          <summary>Parking lot ({s.parkingLot.length})</summary>
          <ul className="plain" style={{ marginTop: 8 }}>{s.parkingLot.map((x, i) => <li key={i}>{x.idea}{x.lane ? <span className="mut"> {x.lane}</span> : null}</li>)}</ul>
        </details>
      )}
    </div></div>
  )
}
