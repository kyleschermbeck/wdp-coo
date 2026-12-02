import { redirect } from 'next/navigation'

// Pop Up Grocer is a story under E4 now (ticket A8), not its own tab (Kyle, 2026-12-02).
// Old links land on the ticket, which carries the launch plan.
export default function PopupPage() {
  redirect('/work/8')
}
