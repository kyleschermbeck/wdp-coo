import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { AddTaskButton } from '@/components/cs/AddTaskButton'
import { Tree } from '@/components/cs/Tree'
import { FollowUpsCard } from '@/components/crm/FollowUpsCard'
import { GmailSync } from '@/components/crm/GmailSync'
import { Av, Card, Empty, Key } from '@/components/cs/ui'
import { WaitingApproval, WaitingTicket } from '@/components/cs/WaitingItem'
import { dueItems, firstName, waitingItems, type CsPriority } from '@/lib/csuite'

// Today: the first screen. What needs Kyle, the week's priorities, the work by epic, and what was just decided.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Today' }

function Priority({ p, i }: { p: CsPriority; i?: number }) {
  return (
    <div className="item">
      <div className="t">{i !== undefined && <span>{i + 1}.</span>}<span>{p.title}</span>{p.action?.num && <Key href={`/work/${p.action.num}`}>A{p.action.num}</Key>}</div>
      <div className="s"><Av role={p.owner} /><span className="tx">{p.nextStep ? <>Next: {p.nextStep}</> : p.why}</span></div>
      {p.cap && <div className="s"><span className="tx">Limit: {p.cap}</span></div>}
    </div>
  )
}

export default function TodayPage() {
  return (
    <CsPage title="Today" sub="What needs you, this week's priorities, and the work by epic." actions={<AddTaskButton />}>
      {s => {
        const waiting = waitingItems(s)
        const decided = (s.decisions ?? []).slice(0, 5)
        const { today, items: due } = dueItems(s)
        return (
          <div className="cols">
            <div>
              <GmailSync />
              <FollowUpsCard />
              {due.length > 0 && (
                <Card title="Due today" aside={String(due.length)}>
                  {due.map(a => (
                    <div className="item" key={a.id}>
                      <div className="t"><Key href={`/work/${a.num}`}>A{a.num}</Key><Link href={`/work/${a.num}`}>{a.title}</Link>{a.due! < today && <span className="pill red">Overdue</span>}</div>
                      <div className="s"><Av role={a.owner} /><span className="tx">{a.steps.find(x => !x.done)?.label ?? a.needs ?? 'Open the ticket for details'}</span></div>
                    </div>
                  ))}
                </Card>
              )}
              <Card title="Waiting on you" aside={waiting.length ? <Link href="/work?filter=wait">{waiting.length} {waiting.length === 1 ? 'ticket' : 'tickets'} &middot; Open in tickets</Link> : String(waiting.length + s.approvals.length)}>
                {waiting.length + s.approvals.length === 0 && <Empty>Nothing is waiting on you.</Empty>}
                {s.approvals.map((a, i) => <WaitingApproval key={'ap' + i} a={a} />)}
                {waiting.map(a => <WaitingTicket key={a.id} a={a} epic={(s.epics ?? []).find(e => e.num === a.epic)} />)}
              </Card>
              <Card title="Work by epic" aside={<Link href="/work">Open all</Link>}>
                <Tree epics={s.epics ?? []} actions={s.actions} controls={false} />
              </Card>
            </div>
            <div>
              {s.northStar && <Card title="North star"><p style={{ margin: 0 }}>{s.northStar}</p></Card>}
              <Card title="Top priorities" aside={s.week ? `week of ${s.week}` : undefined}>
                {s.priorities.length ? s.priorities.map((p, i) => <Priority key={p.id} p={p} i={i} />) : <Empty>No priorities set.</Empty>}
              </Card>
              {s.focus?.topic && (
                <Card title="Building now" aside={s.focus.agents?.map(a => firstName(a.name)).join(', ')}>
                  <p style={{ margin: '0 0 6px', fontWeight: 500 }}>{s.focus.topic}</p>
                  {(s.focus.steps ?? []).map((x, i) => (
                    <div className="item" key={i}><div className="s"><span className={`box${x.status === 'done' ? ' on' : ''}`} /><span className={`tx${x.status === 'done' ? ' strike' : ''}`}>{x.label}</span>{x.status === 'active' && <span className="pill prog">Now</span>}<Av role={x.owner} /></div></div>
                  ))}
                </Card>
              )}
              {s.timeboxed.length > 0 && <Card title="Time-boxed">{s.timeboxed.map(p => <Priority key={p.id} p={p} />)}</Card>}
              <Card title="Recently decided" aside={<Link href="/decisions">All decisions</Link>}>
                {decided.length ? decided.map((d, i) => <div className="item" key={i}><div className="s"><span className="tx">{d.date} &middot; {d.owner}</span></div><div>{d.decision}</div></div>) : <Empty>No decisions yet.</Empty>}
              </Card>
              {s.parkingLot.length > 0 && (
                <Card title="Parking lot" aside="later">
                  {s.parkingLot.map((p, i) => <div className="item" key={i}><div className="s"><span className="tx" style={{ color: 'var(--fg)' }}>{p.idea}</span>{p.lane && <span className="pill todo">{p.lane}</span>}</div></div>)}
                </Card>
              )}
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
