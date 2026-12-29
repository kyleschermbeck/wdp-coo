'use client'

import { useEffect, useState } from 'react'
import type { OrderMargin } from '@/lib/orderMargin'

// Margin per order (A16) card, shared by the order sidebars on Inventory and Money.
// Loads the margin for one order and, on Faire orders, lets Kyle mark the order as referred
// by WDP (0% commission) when Faire corrected the commission after Shopify recorded it.

const FONT: React.CSSProperties = { fontFamily: "'Jost', system-ui, sans-serif" }
const usd = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`
const LABEL_NOTE: Record<string, string> = {
  actual: 'What the Shopify label cost',
  quote: 'Checkout shipping quote less the 20% surcharge',
  'hand-delivered': 'Delivered in person, no label',
  faire: 'Faire or the retailer pays shipping',
  'no shipping': 'No shipping on this order',
  'not synced': 'Not counted until the next Sync',
}

export function OrderMarginPanel({ orderNumber }: { orderNumber: number | null | undefined }) {
  const [state, setState] = useState<{ n: number; m: OrderMargin | null } | null>(null)
  const [version, setVersion] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!orderNumber) return
    let live = true
    fetch(`/api/inventory/order/${orderNumber}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (live) setState({ n: orderNumber, m: d?.margin ?? null }) })
      .catch(() => { if (live) setState({ n: orderNumber, m: null }) })
    return () => { live = false }
  }, [orderNumber, version])

  if (!orderNumber) return null
  if (!state || state.n !== orderNumber) return <p style={{ fontSize: 12, color: '#747474', margin: 0, ...FONT }}>Loading margin…</p>
  const m = state.m
  if (!m) return null

  async function setReferred(referred: boolean) {
    setSaving(true)
    try {
      await fetch('/api/inventory/order-margin-override', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_number: orderNumber, faire_referred: referred }),
      })
      setVersion(v => v + 1)
    } finally { setSaving(false) }
  }

  const good = m.marginAfter >= 0
  const pct = m.marginAfterPct != null ? `${(m.marginAfterPct * 100).toFixed(1)}%` : null
  const isFaire = m.channel.startsWith('Faire')
  const row = (label: string, val: string, sub?: string, strong?: boolean) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '5px 0', borderBottom: '1px solid rgba(216,210,198,0.4)' }}>
      <span style={{ fontSize: 12, color: '#747474', ...FONT }}>{label}{sub && <span style={{ display: 'block', fontSize: 10.5, color: 'rgba(116,116,116,0.7)' }}>{sub}</span>}</span>
      <span style={{ fontSize: 12, fontWeight: strong ? 700 : 500, color: '#2C2C2C', whiteSpace: 'nowrap', ...FONT }}>{val}</span>
    </div>
  )
  return (
    <div style={{ background: '#fff', border: '1px solid rgba(216,210,198,0.7)', borderRadius: 10, padding: '14px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
        <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.6)', margin: 0, ...FONT }}>Margin after shipping</p>
        <span style={{ fontSize: 10.5, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: 'rgba(61,118,132,0.1)', color: '#3d7684', ...FONT }}>{m.channel}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 24, fontWeight: 700, color: good ? '#5c8a3f' : '#C94040', fontVariantNumeric: 'tabular-nums', ...FONT }}>{usd(m.marginAfter)}</span>
        {pct && <span style={{ fontSize: 13, fontWeight: 600, color: '#747474', ...FONT }}>{pct}</span>}
        {m.perJarAfter != null && <span style={{ fontSize: 12, color: '#747474', ...FONT }}>{usd(m.perJarAfter)} a jar · {m.jars} {m.jars === 1 ? 'jar' : 'jars'}</span>}
      </div>
      {m.tags.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {m.tags.map(t => <span key={t} style={{ fontSize: 10.5, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: '#FBF1C4', color: '#6B5A10', ...FONT }}>{t}</span>)}
        </div>
      )}
      {row('Revenue after discounts', usd(m.revenue), 'No tax or shipping')}
      {row('Product cost', `-${usd(m.productCost)}`, m.costLines.map(c => `${c.jars} ${c.title}${c.costEach != null ? ` @ ${usd(c.costEach)}` : ' (no cost)'}`).join(', '))}
      {m.fees.map(f => row(f.label, f.amount ? `-${usd(f.amount)}` : usd(0), f.source === 'faire' ? 'From the Faire order details' : f.source === 'override' ? 'Marked in this app' : undefined))}
      {row('1 Million Jars giving', m.giving ? `-${usd(m.giving)}` : usd(0), m.giving ? `${m.jars} ${m.jars === 1 ? 'jar' : 'jars'} at ${m.givingPerJar >= 1 ? '$' + m.givingPerJar.toFixed(2) : Math.round(m.givingPerJar * 100) + ' cents'} (${m.channel === 'Direct site' ? 'direct site' : 'wholesale'})` : 'None on samples or refunds')}
      {row('Margin before shipping', usd(m.margin))}
      {m.labelSource !== 'faire' && row('Shipping the customer paid', usd(m.shippingPaid))}
      {row('Shipping label', m.labelCost ? `-${usd(m.labelCost)}` : usd(0), LABEL_NOTE[m.labelSource] + (m.labelSource === 'quote' ? ' (estimate)' : ''))}
      {row('Margin after shipping', usd(m.marginAfter), undefined, true)}
      {isFaire && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12, color: '#2C2C2C', cursor: saving ? 'wait' : 'pointer', ...FONT }}>
          <input type="checkbox" checked={m.referred} disabled={saving} onChange={e => setReferred(e.target.checked)} />
          Referred by WDP (0% commission)
          <span style={{ fontSize: 10.5, color: '#747474' }}>Use when Faire waived the commission after the order</span>
        </label>
      )}
      <p style={{ fontSize: 11, color: '#747474', margin: '8px 0 0', ...FONT }}>
        Costs are today&apos;s cost per jar.
      </p>
      {m.notes.map(n => <p key={n} style={{ fontSize: 11, color: '#6B5A10', margin: '4px 0 0', ...FONT }}>{n}</p>)}
    </div>
  )
}
