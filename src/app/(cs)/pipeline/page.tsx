import { redirect } from 'next/navigation'

// The markdown pipeline moved into the CRM (A34, Kyle 2026-12-05). Old links land there.
export default function PipelinePage() {
  redirect('/crm')
}
