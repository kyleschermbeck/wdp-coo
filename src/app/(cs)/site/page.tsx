import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { Card, Empty, Key, Tag } from '@/components/cs/ui'
import { whenET } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Site changes' }

const TONE: Record<string, 'wait' | 'prog' | 'todo' | 'done' | 'red'> = { planned: 'todo', drafted: 'prog', preview: 'wait', approved: 'wait', live: 'done', done: 'done', rejected: 'red' }

export default function SitePage() {
  return (
    <CsPage title="Site changes" sub="One record per change to the live store. Every change is previewed and approved before it goes live.">
      {s => {
        const site = s.site
        const changes = site?.changes ?? []
        return (
          <div className="cols">
            <Card title="Changes" aside={String(changes.length)}>
              {changes.length ? changes.map(c => {
                const t = s.actions.find(a => a.id === c.action)
                return (
                  <div className="item" key={c.id}>
                    <div className="t"><span>{c.title}</span><Tag tone={TONE[c.status] ?? 'todo'}>{c.status}</Tag></div>
                    {c.notes && <div className="s"><span className="tx">{c.notes}</span></div>}
                    {c.files.length > 0 && <div className="s"><span className="tx">Files: {c.files.join(', ')}</span></div>}
                    {t && <div className="s"><Key href={`/work/${t.num}`}>A{t.num}</Key><span className="tx">{t.title}</span></div>}
                  </div>
                )
              }) : <Empty>No site changes recorded.</Empty>}
            </Card>
            <div>
              <Card title="Store">
                <div className="item"><div className="s">Store</div><div>{site?.domain ?? site?.store ?? 'Not recorded'}</div></div>
                <div className="item"><div className="s">Last drift check</div><div>{site?.drift?.checkedAt ? `${whenET(site.drift.checkedAt)} · ${site.drift.ok ? 'matches the backup' : site.drift.error ? 'could not check' : 'differences found'}` : 'Not run yet'}</div></div>
              </Card>
              <Card title="How a change goes live"><p className="small" style={{ margin: 0 }}>Tess drafts it on a preview theme, you approve the preview, then it is published. See the <Link href="/library/playbooks-site-change-workflow">site change workflow</Link>.</p></Card>
            </div>
          </div>
        )
      }}
    </CsPage>
  )
}
