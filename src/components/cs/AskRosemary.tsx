'use client'

import Link from 'next/link'
import { useState } from 'react'
import { X } from 'lucide-react'
import { CopyLine } from './CopyLine'

// "Message Rosemary". The approval queue (ticket A25) will let this send straight to her. Until then it explains
// where changes happen and offers ready-made lines to paste into the Claude chat.
export function AskRosemary({ ticket, compact }: { ticket?: number; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const lines = ticket
    ? [`Rosemary: approve A${ticket}`, `Rosemary: what is left on A${ticket}?`, `Rosemary: move A${ticket} up`]
    : ['Rosemary: what is waiting on me?', 'Rosemary: done: A2, A4', 'Sal: show me the first 10 prospects']
  return (
    <>
      <button type="button" className={`btn${compact ? ' sm' : ''}`} onClick={() => setOpen(true)}>
        {ticket ? `Ask about A${ticket}` : 'Message Rosemary'}
      </button>
      {open && (
        <div className="cs-overlay" role="dialog" aria-modal="true">
          <div className="cs-shade" onClick={() => setOpen(false)} />
          <div className="cs-sheet">
            <div className="cs-sheet-h"><b>Message Rosemary</b><button className="icon" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button></div>
            <div className="cs-sheet-b">
              <p>Changes to priorities, tickets and documents go through Rosemary in the Claude chat on your Mac. Copy a line and paste it there.</p>
              <div className="stack">{lines.map(l => <CopyLine key={l} text={l} label={l} />)}</div>
              <p className="muted small">Coming with ticket A25: Approve, Not now and messages sent from here go to Rosemary&apos;s queue, checked at 7am and 1pm.</p>
              <p className="small">Quick lookups about stock and orders: <Link href="/chat">open the in-app chat</Link>.</p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
