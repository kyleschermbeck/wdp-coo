import Link from 'next/link'
import { CopyLine } from '@/components/cs/CopyLine'
import { StepBox } from '@/components/cs/StepBox'
import { Av, Key, Pill } from '@/components/cs/ui'
import { firstName, type CsAction, type CsApproval, type CsEpic } from '@/lib/csuite'

// Today's "Waiting on you" rows (Kyle, 2026-12-07): tap a row to open its details in place, with a link to the full ticket.
// Native <details>, so it works with no script and the whole row is the tap target. The A number and the title are links
// straight to the ticket page (Kyle, 2026-12-08); tapping anywhere else on the row still opens it in place.

export function WaitingTicket({ a, epic }: { a: CsAction; epic?: CsEpic }) {
  const done = a.steps.filter(x => x.done).length
  const needs = (a.needs ?? 'your decision').replace(/^Kyle:\s*/, '')
  return (
    <details className="item wi">
      <summary>
        <div className="t"><Key href={`/work/${a.num}`}>A{a.num}</Key><Link href={`/work/${a.num}`} className="tlink">{a.title}</Link></div>
        <div className="s"><Av role={a.owner} /><span className="tx">{firstName(a.owner)} needs: {needs}</span></div>
      </summary>
      <div className="wi-body">
        <div className="acts" style={{ marginTop: 0, alignItems: 'center' }}>
          <Pill status={a.status} />
          {epic && <span className="small muted">{epic.id} &middot; {epic.title}</span>}
          <span className="small muted">{a.kind}</span>
          {a.due && <span className="pill red">Due {a.due}</span>}
          {a.coOwners.length > 0 && <span className="small muted">with {a.coOwners.map(firstName).join(', ')}</span>}
        </div>
        <p className="wi-needs"><b>Needs you:</b> {needs}</p>
        {a.steps.length > 0 && (
          <>
            <div className="label">Sub-tasks &middot; {done} of {a.steps.length}</div>
            {a.steps.map((x, i) => (
              <div className="wi-step" key={i}>
                <StepBox ticket={a.num!} index={i} done={x.done} />
                <span className={`tx${x.done ? ' strike' : ''}`}>{x.label}</span>
                <Av role={x.owner} />
              </div>
            ))}
          </>
        )}
        {(a.attachments ?? []).length > 0 && (
          <>
            <div className="label">Documents</div>
            {(a.attachments ?? []).map(d => <div className="wi-step" key={d.id}><Link href={`/library/${d.id}`}>{d.title}</Link><span className="small muted">{d.kind}</span></div>)}
          </>
        )}
        <div className="acts">
          <Link className="btn" href={`/work/${a.num}`}>Open full ticket</Link>
          <CopyLine dark text={`Rosemary: approve A${a.num}`} label="Copy approve line" />
          <CopyLine text={`Rosemary: not now on A${a.num}`} label="Not now" />
        </div>
      </div>
    </details>
  )
}

export function WaitingApproval({ a }: { a: CsApproval }) {
  return (
    <details className="item wi">
      <summary>
        <div className="t"><Pill status="waiting-on-you" /><span>{a.title}</span></div>
        {a.why && <div className="s"><span className="tx">{a.why}</span></div>}
      </summary>
      <div className="wi-body">
        {a.recommended && <p className="wi-needs" style={{ marginTop: 0 }}><b>Recommended:</b> {a.recommended}</p>}
        {a.weighedIn && <p className="wi-needs"><b>Weighed in:</b> {a.weighedIn}</p>}
        {a.disagreement && <p className="wi-needs"><b>Disagreement:</b> {a.disagreement}</p>}
        {a.section && <p className="small muted" style={{ margin: '8px 0 0' }}>In the approvals queue under &ldquo;{a.section}&rdquo;.</p>}
      </div>
    </details>
  )
}
