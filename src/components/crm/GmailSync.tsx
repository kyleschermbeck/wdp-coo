'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

// Checks the hello@ Sent folder when the CRM or Today opens, so emails Kyle sent are logged without a tap. Quiet unless it
// found something. With `button`, also offers "Check Gmail now".
interface Out { status: string; checked: number; logged: { account_id: number; name: string; subject: string }[]; message?: string }

export function GmailSync({ button }: { button?: boolean }) {
  const router = useRouter()
  const [out, setOut] = useState<Out | null>(null)
  const [busy, setBusy] = useState(false)
  const ran = useRef(false)
  const run = async (force: boolean) => {
    setBusy(true)
    try {
      const r = await fetch('/api/crm/gmail-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force }) })
      const j = await r.json() as Out
      setOut(j)
      if (j.logged?.length) { window.dispatchEvent(new Event('crm-changed')); router.refresh() }
    } catch { setOut({ status: 'error', checked: 0, logged: [], message: 'Could not check Gmail just now.' }) } finally { setBusy(false) }
  }
  useEffect(() => { if (!ran.current) { ran.current = true; run(false) } })
  const found = out?.logged?.length ?? 0
  return (
    <div className="small muted" style={{ margin: '0 0 10px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      {found > 0 && <span><b>Found in Gmail:</b> logged {found === 1 ? 'a sent email' : `${found} sent emails`} to {out!.logged.map(l => l.name).join(', ')}.</span>}
      {out && out.status !== 'ok' && out.status !== 'throttled' && <span className="err" style={{ margin: 0 }}>{out.message}</span>}
      {button && <button type="button" className="btn sm" disabled={busy} onClick={() => run(true)}>{busy ? 'Checking Gmail' : 'Check Gmail for sent emails'}</button>}
      {button && out && out.status === 'ok' && found === 0 && <span>Nothing new to log.</span>}
    </div>
  )
}
