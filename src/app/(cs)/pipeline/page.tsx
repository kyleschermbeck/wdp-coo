import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Card, Empty, Key, Pill } from '@/components/cs/ui'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pipeline' }

const STAGES = ['idea', 'researched', 'drafted', 'approved', 'sent', 'replied', 'sampled', 'won', 'lost']

export default function PipelinePage() {
  return (
    <CsPage title="Pipeline" sub="Wholesale and partner outreach, kept by Sal. Nothing is sent without your approval.">
      {s => {
        const rows = s.pipeline?.rows ?? []
        const stageOf = (r: Record<string, string>) => (r.Stage ?? '').toLowerCase()
        const e4 = s.actions.filter(a => a.epic === 4)
        return (
          <>
            <div className="stages">{STAGES.map(st => <div className="stg" key={st}><b>{rows.filter(r => stageOf(r) === st).length}</b><span>{st}</span></div>)}</div>
            <div className="cols">
              <Card title="Prospects" aside={String(rows.length)}>
                {rows.length === 0 ? <Empty>No prospects yet. Sal builds the first 10 under <Link href="/work/10">A10</Link>.</Empty> : (
                  <div className="scrollx"><table className="tbl"><thead><tr><th>Prospect</th><th>Type</th><th>Stage</th><th>Next step</th><th>Date</th></tr></thead>
                    <tbody>{rows.map((r, i) => <tr key={i}><td><b>{r.Prospect}</b>{r['Fit reason'] && <div className="small muted">{r['Fit reason']}</div>}</td><td>{r.Type}</td><td>{r.Stage}</td><td>{r['Next step']}</td><td>{r['Next date']}</td></tr>)}</tbody></table></div>
                )}
              </Card>
              <Card title="E4 Wholesale and outreach" aside={<Link href="/work">All epics</Link>}>
                {e4.map(a => <div className="item" key={a.id}><div className="t"><Key href={`/work/${a.num}`}>A{a.num}</Key><Link href={`/work/${a.num}`}>{a.title}</Link></div><div className="s"><Pill status={a.status} /></div></div>)}
              </Card>
            </div>
          </>
        )
      }}
    </CsPage>
  )
}
