import { CsPage } from '@/components/cs/CsPage'
import { Card, Empty } from '@/components/cs/ui'
import { dayET, firstName } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Activity' }

const LABEL: Record<string, string> = { decision: 'Decision', turn: 'Rosemary', handoff: 'Handoff', file: 'File changed', approval: 'Approval', publish: 'Published' }

export default function ActivityPage() {
  return (
    <CsPage title="Activity" sub="The latest 200 things the team did, newest first.">
      {s => {
        const ev = s.activity ?? []
        if (!ev.length) return <Card><Empty>No activity yet.</Empty></Card>
        const days = [...new Set(ev.map(e => dayET(e.ts)))]
        return days.map(day => (
          <Card key={day} title={day} aside={String(ev.filter(e => dayET(e.ts) === day).length)}>
            {ev.filter(e => dayET(e.ts) === day).map((e, i) => (
              <div className="ev" key={i}>
                <span className="tm">{new Date(e.ts).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })}</span>
                <span className="tx">
                  <b>{LABEL[e.event] ?? e.event}</b>{e.actor ? ` · ${firstName(e.actor)}` : ''}{e.to ? ` to ${firstName(e.to)}` : ''}{e.file ? <span className="muted"> · {e.file}</span> : null}
                  {e.preview && <div className="muted small">{e.preview}</div>}
                </span>
              </div>
            ))}
          </Card>
        ))
      }}
    </CsPage>
  )
}
