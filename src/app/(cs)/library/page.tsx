import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Card, Empty } from '@/components/cs/ui'
import { firstName, whenET, type CsDocument } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Library' }

function Row({ d }: { d: CsDocument }) {
  return (
    <Link className="docrow" href={`/library/${d.id}`}>
      <div className="dt">{d.title}</div>
      <div className="dm">
        <span>{d.kind}</span>
        {d.owner && <span>{[d.owner, ...d.coOwners].map(firstName).join(' + ')}</span>}
        {d.version && <span>{d.version}</span>}
        {d.tickets.length > 0 && <span>{d.tickets.map(t => `A${t}`).join(', ')}</span>}
        {d.updated && <span>{whenET(d.updated)}</span>}
      </div>
      {d.summary && <div className="ds">{d.summary}</div>}
    </Link>
  )
}

const GROUPS: [string, string][] = [
  ['Library', 'Foundational and reusable: brand, company, standards, references.'],
  ['Playbooks', 'How Kyle likes recurring work done.'],
  ['Logs', 'Decisions and feedback, kept by Rosemary.'],
  ['Ticket documents', 'Plans, notes and drafts that belong to a ticket.'],
]

export default function LibraryPage() {
  return (
    <CsPage title="Library" sub="Every C-Suite document. Foundational ones first; the rest are attached to tickets.">
      {s => {
        const docs = s.documents ?? []
        if (!docs.length) return <Card><Empty>No documents published yet.</Empty></Card>
        return (
          <div className="cols">
            <div>
              {GROUPS.filter(([g]) => g !== 'Ticket documents').map(([g, sub]) => {
                const list = docs.filter(d => d.group === g)
                return list.length ? <Card key={g} title={g} aside={String(list.length)}><p className="small muted" style={{ margin: '0 0 6px' }}>{sub}</p>{list.map(d => <Row key={d.id} d={d} />)}</Card> : null
              })}
            </div>
            <div>
              {(() => {
                const list = docs.filter(d => d.group === 'Ticket documents').sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''))
                return <Card title="Ticket documents" aside={String(list.length)}><p className="small muted" style={{ margin: '0 0 6px' }}>{GROUPS[3][1]} Newest first.</p>{list.map(d => <Row key={d.id} d={d} />)}</Card>
              })()}
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
