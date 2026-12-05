import './cs.css'

// The C-Suite screens (Today, Work, Library, Decisions, Team, Pipeline, Site changes, Activity).
// Read only, except the CRM: they show what Rosemary publishes from the C-Suite files. The CRM (A34) saves to the app database.
export default function CsLayout({ children }: { children: React.ReactNode }) {
  return <div className="cs">{children}</div>
}
