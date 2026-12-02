import { CsPage } from '@/components/cs/CsPage'
import { Card, Empty } from '@/components/cs/ui'
import { firstName } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Decisions' }

export default function DecisionsPage() {
  return (
    <CsPage title="Decisions" sub="What was decided, when, why, and who it affects. Newest first.">
      {s => {
        const all = s.decisions ?? []
        if (!all.length) return <Card><Empty>No decisions yet.</Empty></Card>
        const days = [...new Set(all.map(d => d.date))]
        return days.map(day => (
          <Card key={day} title={new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} aside={String(all.filter(d => d.date === day).length)}>
            {all.filter(d => d.date === day).map((d, i) => (
              <div className="item" key={i}>
                <div className="t"><span>{d.decision}</span></div>
                {d.why && <div className="s"><span className="tx">Why: {d.why}</span></div>}
                <div className="s"><span className="tx">{d.owner}{d.for ? ` · for ${d.for.split(',').map(x => firstName(x.trim())).join(', ')}` : ''}</span></div>
              </div>
            ))}
          </Card>
        ))
      }}
    </CsPage>
  )
}
