import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Markdown } from '@/components/cs/Markdown'
import { Av, Card, Empty, Key, Pill } from '@/components/cs/ui'
import { whenET } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Team member' }

export default async function AgentPage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params
  return (
    <CsPage title="Team" actions={<Link className="btn" href="/team">Everyone</Link>}>
      {s => {
        const a = (s.agents ?? []).find(x => x.role === role)
        if (!a) return <Card><Empty>No one with that role.</Empty></Card>
        const tickets = s.actions.filter(x => x.owner === role || x.coOwners.includes(role))
        const open = tickets.filter(x => x.status !== 'done')
        const docs = (s.documents ?? []).filter(d => d.owner === role || d.coOwners.includes(role))
        const decided = (s.decisions ?? []).filter(d => (d.for ?? '').split(',').map(x => x.trim()).some(x => x === role || x === 'all')).slice(0, 8)
        return (
          <div className="cols">
            <div>
              <Card>
                <div className="ahead"><Av role={role} size="lg" /><div><h2 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>{a.first}</h2><div className="muted">{a.title}</div></div></div>
                {a.mission && <p style={{ margin: '12px 0 0' }}><b>Mission:</b> {a.mission}</p>}
                {a.description && <p className="small muted" style={{ margin: '8px 0 0' }}>{a.description}</p>}
                {a.owns.length > 0 && <><div className="label">Owns</div><ul className="bullets">{a.owns.map((o, i) => <li key={i}>{o}</li>)}</ul></>}
                {a.rules && <><div className="label">Rules</div><p className="small" style={{ margin: 0 }}>{a.rules}</p></>}
              </Card>
              <Card title="Open tickets" aside={String(open.length)}>
                {open.length ? open.map(x => (
                  <div className="item" key={x.id}><div className="t"><Key href={`/work/${x.num}`}>A{x.num}</Key><Link href={`/work/${x.num}`}>{x.title}</Link></div><div className="s"><Pill status={x.status} />{x.owner !== role && <span className="tx">supporting</span>}</div></div>
                )) : <Empty>No open tickets.</Empty>}
              </Card>
              <Card title="Inbox" aside={a.inboxUpdated ? whenET(a.inboxUpdated) : undefined}>
                {a.inbox.trim() ? <details><summary className="small" style={{ cursor: 'pointer' }}>Show notes left for {a.first}</summary><div style={{ marginTop: 10 }}><Markdown source={a.inbox} /></div></details> : <Empty>Empty.</Empty>}
              </Card>
            </div>
            <div>
              <Card title="Documents" aside={String(docs.length)}>
                {docs.length ? docs.map(d => <Link className="docrow" key={d.id} href={`/library/${d.id}`}><div className="dt">{d.title}</div><div className="dm">{d.kind}{d.owner !== role ? ' · supporting' : ''}</div></Link>) : <Empty>None yet.</Empty>}
              </Card>
              <Card title="Decisions for them" aside={String(decided.length)}>
                {decided.length ? decided.map((d, i) => <div className="item" key={i}><div className="s"><span className="tx">{d.date}</span></div><div>{d.decision}</div></div>) : <Empty>None yet.</Empty>}
              </Card>
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
