import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { CopyLine } from '@/components/cs/CopyLine'
import { Av, Card, Empty, Pill } from '@/components/cs/ui'
import { firstName } from '@/lib/csuite'
import { recipesForTicket } from '@/lib/ticketRecipes'
import { TicketRecipes } from '@/components/cs/TicketRecipes'
import { StepBox } from '@/components/cs/StepBox'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ticket' }

export default async function TicketPage({ params }: { params: Promise<{ num: string }> }) {
  const { num } = await params
  const n = Number(num)
  return (
    <CsPage title={`Ticket A${n}`} actions={<Link className="btn" href="/work">All tickets</Link>}>
      {async s => {
        const a = s.actions.find(x => x.num === n)
        if (!a) return <Card><Empty>No ticket A{n} in the published plan.</Empty></Card>
        const e = (s.epics ?? []).find(x => x.num === a.epic)
        const docs = (s.documents ?? []).filter(d => d.tickets.includes(n))
        const decisions = (s.decisions ?? []).filter(d => new RegExp(`\\bA${n}\\b`).test(d.decision + ' ' + (d.why ?? '')))
        const done = a.steps.filter(x => x.done).length
        const rec = await recipesForTicket(n, [a.title, a.needs ?? '', ...a.steps.map(x => x.label)].join(' '))
        return (
          <div className="cols">
            <div>
              <Card>
                {e && <div className="small muted"><Link href="/work">{e.id} &middot; {e.title}</Link></div>}
                <h2 style={{ fontSize: 20, fontWeight: 600, margin: '6px 0 10px' }}>{a.title}</h2>
                <div className="acts" style={{ marginTop: 0, alignItems: 'center' }}>
                  <Pill status={a.status} />
                  <span className="small" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Av role={a.owner} />{firstName(a.owner)}</span>
                  {a.coOwners.length > 0 && <span className="small muted">with {a.coOwners.map(firstName).join(', ')}</span>}
                  <span className="small muted">{a.kind}</span>
                  {a.due && <span className="pill red">Due {a.due}</span>}
                </div>
                {a.pending && <p className="small muted" style={{ margin: '10px 0 0' }}>Added in the app. Rosemary files it into the plan at the next publish.</p>}
                {a.needs && <p style={{ margin: '12px 0 0' }}><b>Needs you:</b> {a.needs.replace(/^Kyle:\s*/, '')}</p>}
                <div className="acts">
                  {a.status === 'waiting-on-you' && <CopyLine dark text={`Rosemary: approve A${n}`} label="Copy approve line" />}
                  <CopyLine text={`Rosemary: what is left on A${n}?`} label="Copy a question" />
                </div>
              </Card>
              <Card title="Sub-tasks" aside={`${done} of ${a.steps.length}`}>
                {a.steps.length === 0 && <Empty>No sub-tasks.</Empty>}
                <div className="tree" style={{ border: 0 }}>
                  {a.steps.map((x, i) => (
                    <div className="tr s" key={i} style={{ paddingLeft: 0 }}>
                      <StepBox ticket={n} index={i} done={x.done} />
                      <span className="key">{n}.{i + 1}</span>
                      <span className={`tt${x.done ? ' strike' : ''}`}>{x.label}</span>
                      <span className="meta"><Av role={x.owner} /></span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
            <div>
              <TicketRecipes ticket={n} attached={rec.attached} suggested={rec.suggested} />
              <Card title="Attached documents" aside={String(docs.length)}>
                {docs.length ? docs.map(d => (
                  <Link className="docrow" key={d.id} href={`/library/${d.id}`}><div className="dt">{d.title}</div><div className="dm">{d.kind} &middot; {firstName(d.owner)}{d.version ? ` · ${d.version}` : ''}</div></Link>
                )) : <Empty>No documents attached.</Empty>}
              </Card>
              <Card title="Related decisions" aside={String(decisions.length)}>
                {decisions.length ? decisions.map((d, i) => <div className="item" key={i}><div className="s"><span className="tx">{d.date} &middot; {d.owner}</span></div><div>{d.decision}</div></div>) : <Empty>None mention A{n} yet.</Empty>}
              </Card>
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
