import type { ReactNode } from 'react'
import { getCsuiteSnapshot, isStale, whenET, type CsSnapshot } from '@/lib/csuite'
import { AskRosemary } from './AskRosemary'
import { PageHead } from './ui'

// Frame for every C-Suite screen: title, the read-only line with the publish time, and the content.
export async function CsPage({ title, sub, actions, children }: {
  title: string; sub?: ReactNode; actions?: ReactNode; children: (s: CsSnapshot) => ReactNode
}) {
  const r = await getCsuiteSnapshot()
  const stale = r.state === 'ok' && isStale(r.publishedAt)
  return (
    <div className="cs-page">
      <PageHead title={title} sub={sub} actions={<>{actions}<AskRosemary /></>} />
      <div className={`ro${stale ? ' stale' : ''}`}>
        <b>Read only.</b> You can add tasks and tick sub-tasks. Other changes go through Rosemary.
        {r.state === 'ok' && <span className="ro-t">{stale ? 'Not updated for over a day. ' : 'Updated '}{whenET(r.publishedAt)}</span>}
      </div>
      <div className="cs-body">
        {r.state === 'ok' && children(r.snapshot)}
        {r.state === 'empty' && <div className="card"><h3 className="card-h"><span>Nothing published yet</span></h3><p>Rosemary publishes the C-Suite plan here from the C-Suite folder. Once the publish secret is set up, this fills in.</p></div>}
        {r.state === 'error' && <div className="card"><h3 className="card-h"><span>Could not load</span></h3><p>The published plan could not be read. Try again in a minute.</p></div>}
      </div>
    </div>
  )
}
