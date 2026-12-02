import './cs.css'

// The C-Suite screens (Today, Work, Library, Decisions, Team, Pipeline, Pop Up Grocer, Site changes, Activity).
// All read only: they show what Rosemary publishes from the C-Suite files.
export default function CsLayout({ children }: { children: React.ReactNode }) {
  return <div className="cs">{children}</div>
}
