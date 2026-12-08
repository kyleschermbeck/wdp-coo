import { CsPage } from '@/components/cs/CsPage'
import { Tree } from '@/components/cs/Tree'
import { AddTaskButton } from '@/components/cs/AddTaskButton'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Epics and tickets' }

export default async function WorkPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams
  return (
    <CsPage title="Epics and tickets" sub="Epic, then ticket, then sub-task. Click a row to open it. Click a ticket title for its page." actions={<AddTaskButton />}>
      {s => <Tree epics={s.epics ?? []} actions={s.actions} openEpics={(s.epics ?? []).map(e => e.num)} initialFilter={filter === 'wait' ? 'wait' : undefined} />}
    </CsPage>
  )
}
