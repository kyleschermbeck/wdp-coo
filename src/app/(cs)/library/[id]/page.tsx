import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Markdown } from '@/components/cs/Markdown'
import { Av, Card, Empty, Key } from '@/components/cs/ui'
import { firstName, whenET } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Document' }

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <CsPage title="Document" actions={<Link className="btn" href="/library">Library</Link>}>
      {s => {
        const d = (s.documents ?? []).find(x => x.id === id)
        if (!d) return <Card><Empty>That document is not in the published plan.</Empty></Card>
        const tickets = s.actions.filter(a => a.num && d.tickets.includes(a.num))
        return (
          <div className="cols" style={{ gridTemplateColumns: 'minmax(0, 2.2fr) minmax(0, 1fr)' }}>
            <Card>
              <div className="reader">
                {d.body ? <Markdown source={d.body} /> : <><h2 style={{ fontSize: 20, fontWeight: 600, marginTop: 0 }}>{d.title}</h2><p className="muted">{d.note ?? 'No text to show.'}</p></>}
              </div>
            </Card>
            <div>
              <Card title="About">
                <div className="item"><div className="s">Title</div><div>{d.title}</div></div>
                <div className="item"><div className="s">Type</div><div>{d.kind}{d.version ? ` · ${d.version}` : ''}{d.status ? ` · ${d.status}` : ''}</div></div>
                {d.owner && <div className="item"><div className="s">Owner</div><div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Av role={d.owner} />{firstName(d.owner)}{d.coOwners.length ? <span className="muted small">with {d.coOwners.map(firstName).join(', ')}</span> : null}</div></div>}
                {d.updated && <div className="item"><div className="s">Updated</div><div>{whenET(d.updated)}</div></div>}
                <div className="item"><div className="s">File</div><div className="small" style={{ overflowWrap: 'anywhere' }}>{d.path}</div></div>
              </Card>
              <Card title="Tickets" aside={String(tickets.length)}>
                {tickets.length ? tickets.map(a => <div className="item" key={a.id}><div className="t"><Key href={`/work/${a.num}`}>A{a.num}</Key><Link href={`/work/${a.num}`}>{a.title}</Link></div></div>) : <Empty>{d.library ? 'Foundational. Not tied to one ticket.' : 'Not attached to a ticket.'}</Empty>}
              </Card>
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
