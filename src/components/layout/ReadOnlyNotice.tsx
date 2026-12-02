'use client'

import { useEffect, useState } from 'react'

const FONT = "'Jost', system-ui, sans-serif"

// Shown on the Tasks and Projects screens. They are read only: the server rejects every change and answers with
// { error: 'read_only' }. This banner says so up front, and a short message appears if something is attempted.
export function ReadOnlyNotice() {
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    const original = window.fetch
    window.fetch = async (...args) => {
      const res = await original(...args)
      if (res.status === 403) {
        res.clone().json().then(b => { if (b?.error === 'read_only') { setBlocked(true); setTimeout(() => setBlocked(false), 4000) } }).catch(() => {})
      }
      return res
    }
    return () => { window.fetch = original }
  }, [])

  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 30, background: blocked ? '#FBF1C4' : '#F4F1EA', borderBottom: '1px solid #E4DFD3', padding: '8px 16px', fontFamily: FONT, fontSize: 12.5, color: blocked ? '#6B5A10' : '#747474' }}>
      <b style={{ color: '#1C1A17', fontWeight: 600 }}>Read only.</b>{' '}
      {blocked ? 'That change was not saved. Ask Rosemary to change this.' : 'Ask Rosemary to change this. Open work now lives on Today.'}
    </div>
  )
}
