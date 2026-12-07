import { PageHead } from '@/components/cs/ui'
import { CrmList } from '@/components/crm/CrmList'
import { GmailSync } from '@/components/crm/GmailSync'

// CRM (A34): one record per account, with stages and automatic follow-up dates.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM' }

export default async function CrmPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const { view, q } = await searchParams
  return (
    <div className="cs-page">
      <PageHead title="CRM" sub="Every prospect, customer and retailer, one record each, with their orders. Agents add and research; nothing is sent without you." />
      <div className="cs-body"><GmailSync button /><CrmList initialView={view} initialQ={q} /></div>
    </div>
  )
}
