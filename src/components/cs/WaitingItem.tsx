import Link from 'next/link'
import { CopyLine } from '@/components/cs/CopyLine'
import { StepBox } from '@/components/cs/StepBox'
import { TicketSidebar } from '@/components/cs/TicketSidebar'
import { Av, Pill } from '@/components/cs/ui'
import { firstName, type CsAction, type CsApproval, type CsEpic } from '@/lib/csuite'

// Today's "Waiting on you" rows. Tickets open in a sidebar (Kyle, 2026-12-09) so Today stays on screen; the sidebar has the
// full details and a link to the full ticket. Approvals from the approvals queue open there too.

export function WaitingAll({ approvals, tickets, epics }: { approvals: CsApproval[]; tickets: CsAction[]; epics: CsEpic[] }) {
  return (
    <TicketSidebar items={[...approvals.map(approvalPane), ...tickets.map(a => {
      const epic = epics.find(e => e.num === a.epic)
      const done = a.steps.filter(x => x.done).length
      const needs = (a.needs ?? 'your decision').replace(/^Kyle:\s*/, '')
      return {
        id: `a${a.num}`,
        tag: `A${a.num}`,
        title: a.title,
        row: (
          <>
            <div className="t"><span className="key">A{a.num}</span><span className="tlink">{a.title}</span></div>
            <div className="s"><Av role={a.owner} /><span className="tx">{firstName(a.owner)} needs: {needs}</span></div>
          </>
        ),
        detail: (
          <div className="tk-body">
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
                {(a.attachments ?? []).map(d => <div className="wi-step" key={d.id ?? d.title}>{d.id ? <Link href={`/library/${d.id}`}>{d.title}</Link> : <span>{d.title}</span>}<span className="small muted">{d.kind}</span></div>)}
              </>
            )}
            <div className="acts">
              <Link className="btn" href={`/work/${a.num}`}>Open full ticket</Link>
              <CopyLine dark text={`Rosemary: approve A${a.num}`} label="Copy approve line" />
              <CopyLine text={`Rosemary: not now on A${a.num}`} label="Not now" />
            </div>
          </div>
        ),
      }
    })]} />
  )
}

function approvalPane(a: CsApproval, i: number) {
  return {
    id: `ap${i}`,
    title: a.title,
    row: (
      <>
        <div className="t"><Pill status="waiting-on-you" /><span className="tlink">{a.title}</span></div>
        {a.why && <div className="s"><span className="tx">{a.why}</span></div>}
      </>
    ),
    detail: (
      <div className="tk-body">
        <div className="acts" style={{ marginTop: 0, alignItems: 'center' }}><Pill status="waiting-on-you" /></div>
        {a.why && <p className="wi-needs"><b>Why now:</b> {a.why}</p>}
        {a.recommended && <p className="wi-needs"><b>Recommended:</b> {a.recommended}</p>}
        {a.weighedIn && <p className="wi-needs"><b>Weighed in:</b> {a.weighedIn}</p>}
        {a.disagreement && <p className="wi-needs"><b>Disagreement:</b> {a.disagreement}</p>}
        {a.section && <p className="small muted" style={{ margin: '8px 0 0' }}>In the approvals queue under &ldquo;{a.section}&rdquo;.</p>}
      </div>
    ),
  }
}
