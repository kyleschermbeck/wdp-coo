import { notFound } from 'next/navigation'
import { CrmAccount } from '@/components/crm/CrmAccount'
import { getCsuiteSnapshot } from '@/lib/csuite'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM account' }

export default async function CrmAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  const plan = await getCsuiteSnapshot()
  const epics = plan.state === 'ok' ? (plan.snapshot.epics ?? []).map(e => ({ num: e.num, id: e.id, title: e.title })) : []
  const tasks = plan.state === 'ok' ? plan.snapshot.actions.flatMap(a => (a.num == null ? [] : [{ num: a.num, title: a.title, status: a.status, owner: a.owner, due: a.due ?? null }])) : []
  return <div className="cs-page"><div className="cs-body" style={{ paddingTop: 16 }}><CrmAccount id={id} epics={epics} tasks={tasks} /></div></div>
}
