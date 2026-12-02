import { CsPage } from '@/components/cs/CsPage'
import { Tree } from '@/components/cs/Tree'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Epics and tickets' }

export default function WorkPage() {
  return (
    <CsPage title="Epics and tickets" sub="Epic, then ticket, then sub-task. Click a row to open it. Click a ticket title for its page.">
      {s => <Tree epics={s.epics ?? []} actions={s.actions} openEpics={(s.epics ?? []).map(e => e.num)} />}
    </CsPage>
  )
}
