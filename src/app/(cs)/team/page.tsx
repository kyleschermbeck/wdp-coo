import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Av, Card, Empty } from '@/components/cs/ui'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Team' }

export default function TeamPage() {
  return (
    <CsPage title="Team" sub="Kyle's C-Suite. Each agent owns a lane, works in the C-Suite folder, and never sends, buys or publishes without Kyle's yes.">
      {s => {
        const agents = s.agents ?? []
        if (!agents.length) return <Card><Empty>No agents published yet.</Empty></Card>
        return (
          <div className="cols3">
            {agents.map(a => {
              const open = s.actions.filter(x => x.status !== 'done' && (x.owner === a.role || x.coOwners.includes(a.role)))
              const waiting = open.filter(x => x.status === 'waiting-on-you').length
              const docs = (s.documents ?? []).filter(d => d.owner === a.role || d.coOwners.includes(a.role)).length
              return (
                <Link key={a.role} href={`/team/${a.role}`} className="agent" style={{ borderLeftColor: a.hue === '#1C1A17' ? '#D8D2C6' : a.hue }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Av role={a.role} /><div><b>{a.first}</b><div className="ttl">{a.title}</div></div></div>
                  {a.mission && <p>{a.mission}</p>}
                  <div className="nums"><span>{open.length} open tickets</span>{waiting > 0 && <span>{waiting} waiting on you</span>}<span>{docs} documents</span></div>
                </Link>
              )
            })}
          </div>
        )
      }}
    </CsPage>
  )
}
