import { PageHead } from '@/components/cs/ui'
import { CrmList } from '@/components/crm/CrmList'

// CRM (A34): one record per account, with stages and automatic follow-up dates.
export const dynamic = 'force-dynamic'
export const metadata = { title: 'CRM' }

export default function CrmPage() {
  return (
    <div className="cs-page">
      <PageHead title="CRM" sub="Every prospect and customer, one record each. Agents add and research; nothing is sent without you." />
      <div className="cs-body"><CrmList /></div>
    </div>
  )
}
