'use client'

import { useState } from 'react'

// Copies a ready-made line for Rosemary. Until the approval queue (A25) exists, Kyle pastes it in the Claude chat.
export function CopyLine({ text, label, dark }: { text: string; label: string; dark?: boolean }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`btn sm${dark ? ' dark' : ''}`}
      title={`Copies: ${text}`}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2200) } catch { /* clipboard refused */ }
      }}
    >
      {done ? 'Copied. Paste to Rosemary' : label}
    </button>
  )
}
