import { redirect } from 'next/navigation'

// The old Competitive page (hardcoded design-spec numbers) was replaced by the Landscape page,
// which shows Sal's sourced report (Kyle, 2026-12-09). Old links land there.
export default function CompetitivePage() {
  redirect('/landscape')
}
