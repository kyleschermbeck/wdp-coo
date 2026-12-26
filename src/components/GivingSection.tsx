'use client'

import type { GivingSummary } from '@/lib/giving'

// Giving (1 Million Jars) on the Money page: what is set aside for the chosen period and where it goes.
// Direct-site orders give $1 a jar to the cause the customer chose. Wholesale gives 25 cents a jar (50 cents
// from 2027-01-01), split evenly across the causes until wholesale buyers can choose. Read only.

const FONT: React.CSSProperties = { fontFamily: "'Jost', system-ui, sans-serif" }
const INK = '#2C2C2C', MUTED = '#747474'
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const LABEL: React.CSSProperties = { fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.6)', margin: 0, ...FONT }

export function GivingSection({ giving }: { giving: GivingSummary | null | undefined }) {
  return (
    <div className="bg-white rounded-xl border border-mushroom/50 p-6" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-ink" style={{ ...FONT, letterSpacing: '0.12em', margin: 0 }}>Giving · 1 Million Jars</h2>
        <span style={{ fontSize: 11, color: MUTED, ...FONT }}>Set aside from orders in this period · paid end of March and September, starting 2027</span>
      </div>
      {giving === undefined ? <p style={{ fontSize: 13, color: MUTED, margin: 0, ...FONT }}>Loading giving…</p>
        : giving === null ? <p style={{ fontSize: 13, color: '#C27A54', margin: 0, ...FONT }}>Giving could not load.</p>
        : giving.direct.jars + giving.wholesale.jars === 0 ? <p style={{ fontSize: 13, color: MUTED, margin: 0, ...FONT }}>No orders in this period.</p>
        : <Body g={giving} />}
    </div>
  )
}

function Body({ g }: { g: GivingSummary }) {
  const tiles = [
    { label: 'Set aside', value: usd(g.total), sub: `${(g.direct.jars + g.wholesale.jars).toLocaleString()} jars` },
    { label: 'Direct site', value: usd(g.direct.amount), sub: `$${g.rates.direct.toFixed(2)} × ${g.direct.jars.toLocaleString()} jars · customers choose the cause` },
    { label: 'Wholesale', value: usd(g.wholesale.amount), sub: `${g.wholesale.byRate.map(r => `${Math.round(r.perJar * 100)}¢ × ${r.jars.toLocaleString()}`).join(' + ') || '0'} jars · split evenly across ${g.wholesale.causes.length} causes` },
  ]
  const cell: React.CSSProperties = { padding: '8px 6px', fontSize: 12.5, color: INK, fontVariantNumeric: 'tabular-nums', ...FONT }
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
        {tiles.map(x => (
          <div key={x.label} style={{ border: '1px solid rgba(216,210,198,0.6)', borderRadius: 10, padding: '12px 14px' }}>
            <p style={LABEL}>{x.label}</p>
            <p style={{ fontSize: 22, fontWeight: 600, color: INK, margin: '4px 0 2px', ...FONT }}>{x.value}</p>
            <p style={{ fontSize: 11, color: MUTED, margin: 0, ...FONT }}>{x.sub}</p>
          </div>
        ))}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['Cause', 'Direct jars', 'Direct', 'Wholesale share', 'Total'].map((h, i) => (
                <th key={h} style={{ ...LABEL, textAlign: i === 0 ? 'left' : 'right', padding: '6px 6px', borderBottom: '1px solid rgba(216,210,198,0.6)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {g.byCause.map(r => (
              <tr key={r.cause} style={{ borderTop: '1px solid rgba(216,210,198,0.3)' }}>
                <td style={{ ...cell, fontVariantNumeric: 'normal' }}>{r.cause}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{r.directJars.toLocaleString()}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{usd(r.direct)}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{usd(r.wholesale)}</td>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{usd(r.total)}</td>
              </tr>
            ))}
            <tr style={{ borderTop: '1px solid rgba(216,210,198,0.6)' }}>
              <td style={{ ...cell, fontWeight: 600, fontVariantNumeric: 'normal' }}>Total</td>
              <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{g.direct.jars.toLocaleString()}</td>
              <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{usd(g.direct.amount)}</td>
              <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{usd(g.wholesale.amount)}</td>
              <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{usd(g.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p style={{ fontSize: 11.5, color: 'rgba(116,116,116,0.7)', margin: 0, ...FONT }}>
        The cause comes from the order&apos;s 1MJ Cause note.
        {g.direct.noCauseOrders > 0 && ` ${g.direct.noCauseOrders} direct ${g.direct.noCauseOrders === 1 ? 'order' : 'orders'} (${g.direct.noCauseJars} jars) had none and went to Food Bank of Central and Eastern NC.`}
        {' '}Wholesale means Faire and direct wholesale. Samples, refunds, cancelled and test orders are left out. Jars include free promo jars.
      </p>
    </>
  )
}
