import { notFound } from 'next/navigation'
import { CrmAccount } from '@/components/crm/CrmAccount'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM account' }

export default async function CrmAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id <= 0) notFound()
  return <div className="cs-page"><div className="cs-body" style={{ paddingTop: 16 }}><CrmAccount id={id} /></div></div>
}
