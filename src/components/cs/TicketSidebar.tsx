'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

// Today's tickets and approvals (Kyle, 2026-12-09): click a row and its details open in a sidebar, so Today stays on
// screen while he reads. The rows and the details are built on the server and passed in; this only handles which one is open.
// Click the same row again, press Escape, or use the close button to shut it. If the ticket stops waiting on him (he ticks
// the last thing) it drops off the list and the sidebar closes by itself.
export interface TicketPane { id: string; tag?: string; title: string; row: ReactNode; detail: ReactNode }

export function TicketSidebar({ items, insert, more = [], moreLabel, gridClass, moreGridClass }: {
  items: TicketPane[]; insert?: { at: number; node: ReactNode }; more?: TicketPane[]; moreLabel?: string
  gridClass?: string; moreGridClass?: string
}) {
  const [open, setOpen] = useState<string | null>(null)
  const cur = [...items, ...more].find(i => i.id === open) ?? null
  useEffect(() => {
    if (!cur) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cur])
  const row = (i: TicketPane) => (
    <button type="button" key={i.id} className={`wi-row${open === i.id ? ' on' : ''}`} aria-expanded={open === i.id} aria-controls="ticket-side" onClick={() => setOpen(open === i.id ? null : i.id)}>
          {i.row}
        </button>
  )
  return (
    <>
      <div className={gridClass}>
        {items.slice(0, insert ? insert.at : items.length).map(row)}
        {insert?.node}
        {insert && items.slice(insert.at).map(row)}
      </div>
      {more.length > 0 && (
        <details className="more">
          <summary>{moreLabel}</summary>
          <div className={moreGridClass}>{more.map(row)}</div>
        </details>
      )}
      {cur && (
        <>
          <div className="tk-scrim" onClick={() => setOpen(null)} />
          <aside className="tk-side" id="ticket-side" role="dialog" aria-label={`Details for ${cur.title}`}>
            <div className="tk-head">
              <span className="tk-title">{cur.tag && <span className="key">{cur.tag}</span>} {cur.title}</span>
              <button type="button" className="icon" aria-label="Close details" onClick={() => setOpen(null)}><X size={18} /></button>
            </div>
            {cur.detail}
          </aside>
        </>
      )}
    </>
  )
}
