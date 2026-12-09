import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Markdown } from '@/components/cs/Markdown'
import { Av, Card, Empty, Key } from '@/components/cs/ui'
import { firstName, whenET } from '@/lib/csuite'

// Landscape and white space (A30), its own view (Kyle, 2026-12-09). Shows whatever Sal last published from
// ops/plans/landscape-and-white-space.md: the Monday scan publishes the C-Suite snapshot after every update.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Landscape' }

const PATH = 'ops/plans/landscape-and-white-space.md'

export default function LandscapePage() {
  return (
    <CsPage title="Landscape" actions={<Link className="btn" href="/crm">CRM</Link>}>
      {s => {
        const d = (s.documents ?? []).find(x => x.path === PATH)
        if (!d) return <Card><Empty>The landscape report has not been published yet.</Empty></Card>
        const tickets = s.actions.filter(a => a.num && d.tickets.includes(a.num))
        return (
          <div className="cols" style={{ gridTemplateColumns: 'minmax(0, 2.2fr) minmax(0, 1fr)' }}>
            <Card>
              <div className="reader">
                {d.body ? <Markdown source={d.body} /> : <p className="muted">{d.note ?? 'No text to show.'}</p>}
              </div>
            </Card>
            <div>
              <Card title="About">
                {d.version && <div className="item"><div className="s">Edition</div><div>{d.version}{d.status ? ` · ${d.status}` : ''}</div></div>}
                {d.updated && <div className="item"><div className="s">Last published</div><div>{whenET(d.updated)}</div></div>}
                {d.owner && <div className="item"><div className="s">Owner</div><div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Av role={d.owner} />{firstName(d.owner)}{d.coOwners.length ? <span className="muted small">with {d.coOwners.map(firstName).join(', ')}</span> : null}</div></div>}
                <div className="item"><div className="s">Cadence</div><div className="small">Full update the first Monday of each month, prospect scan every Monday. Each run publishes here.</div></div>
              </Card>
              <Card title="Tickets" aside={String(tickets.length)}>
                {tickets.length ? tickets.map(a => <div className="item" key={a.id}><div className="t"><Key href={`/work/${a.num}`}>A{a.num}</Key><Link href={`/work/${a.num}`}>{a.title}</Link></div></div>) : <Empty>Not attached to a ticket.</Empty>}
              </Card>
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
