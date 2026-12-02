import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Markdown } from '@/components/cs/Markdown'
import { Card, Empty, Key, Pill } from '@/components/cs/ui'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pop Up Grocer' }

export default function PopupPage() {
  return (
    <CsPage title="Pop Up Grocer NYC" sub="Consignment launch, April 2027. Epic E2.">
      {s => {
        const tickets = s.actions.filter(a => a.epic === 2)
        const plan = (s.documents ?? []).find(d => d.id === 'plans-pop-up-grocery')
        return (
          <div className="cols" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.6fr)' }}>
            <div>
              <Card title="Tickets" aside={String(tickets.length)}>
                {tickets.length ? tickets.map(a => {
                  const d = a.steps.filter(x => x.done).length
                  return <div className="item" key={a.id}><div className="t"><Key href={`/work/${a.num}`}>A{a.num}</Key><Link href={`/work/${a.num}`}>{a.title}</Link></div><div className="s"><Pill status={a.status} /><span className="tx">{d} of {a.steps.length} steps</span></div>{a.needs && <div className="s"><span className="tx">Needs you: {a.needs.replace(/^Kyle:\s*/, '')}</span></div>}</div>
                }) : <Empty>No tickets.</Empty>}
              </Card>
            </div>
            <Card title="Launch plan" aside={plan ? <Link href={`/library/${plan.id}`}>Open in Library</Link> : undefined}>
              {plan?.body ? <Markdown source={plan.body} /> : <Empty>The launch plan is not published yet.</Empty>}
            </Card>
          </div>
        )
      }}
    </CsPage>
  )
}
