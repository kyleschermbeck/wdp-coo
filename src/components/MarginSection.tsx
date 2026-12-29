'use client'

import { useEffect, useMemo, useState } from 'react'
import type { MarginSummary, MarginOrderRowOut, WeekPoint } from '@/lib/marginSummary'
import { rangeQuery, type DateRange } from '@/lib/dateRange'

// Margin per order on the Money page (A16, now after 1 Million Jars giving): totals for the chosen period, a split by order
// type, a weekly trend, and one row per order, newest first, sortable by margin so thin orders surface.
// Read only. Uses the definition Kyle approved on 2026-12-01, shown after shipping
// (label cost = the Shopify label price; $0 on Faire).

const FONT: React.CSSProperties = { fontFamily: "'Jost', system-ui, sans-serif" }
const BAR = '#0b84a0' // single series; passes the chart palette checks on white
const INK = '#2C2C2C', MUTED = '#747474', GRID = 'rgba(216,210,198,0.6)'
const usd = (n: number, cents = true) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`
const pct = (p: number | null) => (p == null ? '—' : `${(p * 100).toFixed(1)}%`)
const LABEL: React.CSSProperties = { fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.6)', margin: 0, ...FONT }

export function MarginSection({ range, onOpenOrder }: { range: DateRange; onOpenOrder?: (shopifyId: string) => void }) {
  const [data, setData] = useState<{ key: string; s: MarginSummary | null } | null>(null)
  const key = rangeQuery(range)

  useEffect(() => {
    let live = true
    fetch(`/api/financials/margin-summary?${key}`)
      .then(r => (r.ok ? r.json() : null))
      .then(s => { if (live) setData({ key, s }) })
      .catch(() => { if (live) setData({ key, s: null }) })
    return () => { live = false }
  }, [key])

  const s = data?.key === key ? data.s : undefined
  return (
    <div className="bg-white rounded-xl border border-mushroom/50 p-6" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-ink" style={{ ...FONT, letterSpacing: '0.12em', margin: 0 }}>Margin per order</h2>
        <span style={{ fontSize: 11, color: MUTED, ...FONT }}>After shipping and 1 Million Jars giving · today&apos;s cost per jar · card fees estimated at 2.9% + $0.30</span>
      </div>
      {s === undefined ? <p style={{ fontSize: 13, color: MUTED, margin: 0, ...FONT }}>Loading margin…</p>
        : s === null ? <p style={{ fontSize: 13, color: '#C27A54', margin: 0, ...FONT }}>Margin could not load.</p>
        : s.totals.orders === 0 ? <p style={{ fontSize: 13, color: MUTED, margin: 0, ...FONT }}>No orders in this period.</p>
        : <Body s={s} onOpenOrder={onOpenOrder} />}
    </div>
  )
}

function Body({ s, onOpenOrder }: { s: MarginSummary; onOpenOrder?: (id: string) => void }) {
  const t = s.totals
  return (
    <>
      {/* Tiles */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        {[
          { label: 'Total margin', value: usd(t.marginAfter), sub: `on ${usd(t.revenue, false)} revenue · ${usd(t.margin, false)} before shipping` },
          { label: 'Margin %', value: pct(t.marginAfterPct), sub: 'of revenue after discounts' },
          { label: 'Per jar', value: t.perJarAfter != null ? usd(t.perJarAfter) : '—', sub: `${t.jars.toLocaleString()} jars` },
          { label: 'Orders', value: String(t.orders), sub: `${usd(t.productCost, false)} cost · ${usd(t.fees, false)} fees · ${usd(t.giving, false)} giving · ${usd(t.labelCost, false)} labels` },
        ].map(x => (
          <div key={x.label} style={{ border: '1px solid rgba(216,210,198,0.6)', borderRadius: 10, padding: '12px 14px' }}>
            <p style={LABEL}>{x.label}</p>
            <p style={{ fontSize: 22, fontWeight: 700, color: INK, margin: '4px 0 2px', fontVariantNumeric: 'tabular-nums', ...FONT }}>{x.value}</p>
            <p style={{ fontSize: 11, color: MUTED, margin: 0, ...FONT }}>{x.sub}</p>
          </div>
        ))}
      </div>

      {(s.samples.orders > 0 || s.excluded.length > 0) && (
        <p style={{ fontSize: 11.5, color: MUTED, margin: 0, ...FONT }}>
          {s.totals.orders} orders counted. Left out: {[
            s.samples.orders ? `${s.samples.orders} ${s.samples.orders === 1 ? 'sample' : 'samples'}` : '',
            ...(['test order', 'refunded', 'voided', 'cancelled'] as const).map(r => {
              const n = s.excluded.filter(e => e.reason === r).length
              return n ? `${n} ${r === 'test order' ? 'test' : r === 'cancelled' ? 'cancelled' : n === 1 ? 'refund' : 'refunds'}` : ''
            }),
          ].filter(Boolean).join(', ')}.
        </p>
      )}

      {/* By order type */}
      <div>
        <p style={{ ...LABEL, marginBottom: 6 }}>By order type</p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', ...FONT }}>
            <thead><tr>{['Type', 'Orders', 'Jars', 'Revenue', 'Margin', 'Margin %', 'Per jar'].map((h, i) => <th key={h} style={{ textAlign: i ? 'right' : 'left', fontSize: 10.5, fontWeight: 600, color: MUTED, padding: '6px 8px', borderBottom: `1px solid ${GRID}` }}>{h}</th>)}</tr></thead>
            <tbody>
              {s.byChannel.map(c => (
                <tr key={c.channel}>
                  <td style={{ fontSize: 12.5, color: INK, padding: '7px 8px', borderBottom: `1px solid ${GRID}` }}>{c.channel === 'Faire' ? 'Faire (fees not synced)' : c.channel}</td>
                  {[String(c.orders), String(c.jars), usd(c.revenue, false), usd(c.marginAfter, false), pct(c.marginAfterPct), c.jars ? usd(c.marginAfter / c.jars) : '—'].map((v, i) => (
                    <td key={i} style={{ fontSize: 12.5, color: INK, padding: '7px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', borderBottom: `1px solid ${GRID}` }}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Weekly trend */}
      <WeeklyTrend weeks={s.weeks} />

      {/* Orders */}
      <OrderTable orders={s.orders} onOpenOrder={onOpenOrder} />

      {/* What is left out */}
      <div style={{ fontSize: 11, color: MUTED, ...FONT, display: 'flex', flexDirection: 'column', gap: 3 }}>
        {s.samples.orders > 0 && <span>Samples, shown as marketing cost and not in the totals: {s.samples.orders} {s.samples.orders === 1 ? 'order' : 'orders'}, {s.samples.jars} jars, {usd(s.samples.cost)} cost.</span>}
        {s.excluded.length > 0 && <span>Left out: {s.excluded.map(e => `${e.name} (${e.reason})`).join(', ')}.</span>}
        <span>Shipping label cost is what the Shopify label cost; until one is recorded, the checkout quote less your 20% packing surcharge. It is $0 on Faire orders and on orders delivered in person (friends and family, PARTYPEOPLE, pickup). Pop Up Grocer is settled per term, not per order, and is not in these totals.</span>
      </div>
    </>
  )
}

function WeeklyTrend({ weeks }: { weeks: WeekPoint[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const W = 720, H = 220, L = 52, R = 12, T = 12, B = 28
  const max = Math.max(0, ...weeks.map(w => w.marginAfter))
  const min = Math.min(0, ...weeks.map(w => w.marginAfter))
  const step = niceStep((max - min) / 4 || 1)
  const top = Math.ceil(max / step) * step || step
  const bottom = Math.floor(min / step) * step
  const y = (v: number) => T + ((top - v) / (top - bottom)) * (H - T - B)
  const slot = (W - L - R) / Math.max(1, weeks.length)
  const bw = Math.min(24, slot * 0.6)
  const ticks: number[] = []
  for (let v = bottom; v <= top + 1e-9; v += step) ticks.push(v)
  const labelEvery = Math.ceil(weeks.length / 8)
  const fmtWeek = (k: string) => new Date(k + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const h = hover != null ? weeks[hover] : null

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <p style={LABEL}>Margin by week</p>
        <button onClick={() => setAsTable(v => !v)} style={{ fontSize: 11, color: '#3d7684', background: 'none', border: 'none', cursor: 'pointer', ...FONT }}>{asTable ? 'Show chart' : 'Show as table'}</button>
      </div>
      {asTable ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', ...FONT }}>
            <thead><tr>{['Week of', 'Orders', 'Jars', 'Revenue', 'Margin', 'Margin %'].map((x, i) => <th key={x} style={{ textAlign: i ? 'right' : 'left', fontSize: 10.5, fontWeight: 600, color: MUTED, padding: '5px 8px', borderBottom: `1px solid ${GRID}` }}>{x}</th>)}</tr></thead>
            <tbody>{weeks.map(w => (
              <tr key={w.weekStart}>{[fmtWeek(w.weekStart), String(w.orders), String(w.jars), usd(w.revenue, false), usd(w.marginAfter), pct(w.marginAfterPct)].map((v, i) => <td key={i} style={{ fontSize: 12, color: INK, padding: '5px 8px', textAlign: i ? 'right' : 'left', fontVariantNumeric: 'tabular-nums', borderBottom: `1px solid ${GRID}` }}>{v}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Margin per week in dollars" style={{ display: 'block', ...FONT }} onMouseLeave={() => setHover(null)}>
            {ticks.map(v => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#B9B2A4' : GRID} strokeWidth={1} />
                <text x={L - 8} y={y(v) + 3.5} textAnchor="end" fontSize={10.5} fill={MUTED}>{usd(v, false)}</text>
              </g>
            ))}
            {weeks.map((w, i) => {
              const cx = L + slot * i + slot / 2
              const y0 = y(0), y1 = y(w.marginAfter)
              const hgt = Math.abs(y1 - y0)
              const r = Math.min(4, hgt)
              const x0 = cx - bw / 2
              const d = w.marginAfter >= 0
                ? `M${x0},${y0} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + bw - r} Q${x0 + bw},${y1} ${x0 + bw},${y1 + r} V${y0} Z`
                : `M${x0},${y0} V${y1 - r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + bw - r} Q${x0 + bw},${y1} ${x0 + bw},${y1 - r} V${y0} Z`
              return (
                <g key={w.weekStart}>
                  {hgt > 0 && <path d={d} fill={BAR} opacity={hover == null || hover === i ? 1 : 0.45} />}
                  {i % labelEvery === 0 && <text x={cx} y={H - 8} textAnchor="middle" fontSize={10.5} fill={MUTED}>{fmtWeek(w.weekStart)}</text>}
                  <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`Week of ${fmtWeek(w.weekStart)}: margin ${usd(w.marginAfter)}, ${w.orders} orders`} />
                </g>
              )
            })}
          </svg>
          {h && hover != null && (
            <div style={{ position: 'absolute', top: 4, left: `min(max(${((L + slot * hover + slot / 2) / W) * 100}% - 80px, 0px), calc(100% - 170px))`, width: 160, pointerEvents: 'none', background: '#fff', border: '1px solid rgba(216,210,198,0.9)', borderRadius: 8, padding: '8px 10px', boxShadow: '0 4px 14px rgba(44,44,44,0.10)', ...FONT }}>
              <p style={{ fontSize: 11, color: MUTED, margin: '0 0 2px' }}>Week of {fmtWeek(h.weekStart)}</p>
              <p style={{ fontSize: 14, fontWeight: 700, color: INK, margin: 0 }}>{usd(h.marginAfter)} <span style={{ fontSize: 11, fontWeight: 500, color: MUTED }}>{pct(h.marginAfterPct)}</span></p>
              <p style={{ fontSize: 11, color: MUTED, margin: '2px 0 0' }}>{h.orders} orders · {h.jars} jars · {usd(h.revenue, false)} revenue</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

type SortKey = 'date' | 'marginAfter' | 'marginAfterPct' | 'revenue'

function OrderTable({ orders, onOpenOrder }: { orders: MarginOrderRowOut[]; onOpenOrder?: (id: string) => void }) {
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'date', dir: -1 })
  const [showAll, setShowAll] = useState(false)
  const sorted = useMemo(() => {
    const v = (o: MarginOrderRowOut) => sort.k === 'date' ? new Date(o.date).getTime() : sort.k === 'marginAfterPct' ? (o.marginAfterPct ?? -Infinity) : o[sort.k]
    return [...orders].sort((a, b) => (v(a) - v(b)) * sort.dir)
  }, [orders, sort])
  const list = showAll ? sorted : sorted.slice(0, 12)
  const head = (label: string, k?: SortKey, right = true) => (
    <th key={label} style={{ textAlign: right ? 'right' : 'left', fontSize: 10.5, fontWeight: 600, color: MUTED, padding: '6px 8px', borderBottom: `1px solid ${GRID}`, whiteSpace: 'nowrap' }}>
      {k ? <button onClick={() => setSort(p => ({ k, dir: p.k === k ? (p.dir === 1 ? -1 : 1) : (k === 'date' ? -1 : 1) }))} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: sort.k === k ? INK : MUTED, fontWeight: 600, fontSize: 10.5, ...FONT }}>{label}{sort.k === k ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</button> : label}
    </th>
  )
  return (
    <div>
      <p style={{ ...LABEL, marginBottom: 6 }}>Orders <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>· newest first, click a column to sort</span></p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', ...FONT }}>
          <thead><tr>{head('Order', undefined, false)}{head('Date', 'date')}{head('Type', undefined, false)}{head('Jars')}{head('Revenue', 'revenue')}{head('Cost')}{head('Fees')}{head('Shipping')}{head('Margin', 'marginAfter')}{head('%', 'marginAfterPct')}</tr></thead>
          <tbody>
            {list.map(o => (
              <tr key={o.orderNumber} onClick={() => onOpenOrder?.(o.shopifyId)} style={{ cursor: onOpenOrder ? 'pointer' : 'default' }}>
                <td style={{ fontSize: 12.5, fontWeight: 600, color: INK, padding: '6px 8px', borderBottom: `1px solid ${GRID}`, whiteSpace: 'nowrap' }}>{o.name}</td>
                <td style={{ fontSize: 12, color: MUTED, padding: '6px 8px', textAlign: 'right', borderBottom: `1px solid ${GRID}`, whiteSpace: 'nowrap' }}>{new Date(o.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                <td style={{ fontSize: 12, color: INK, padding: '6px 8px', borderBottom: `1px solid ${GRID}`, whiteSpace: 'nowrap' }}>{o.channel}{o.estimate ? <span style={{ color: MUTED }}> · est.</span> : null}</td>
                {[String(o.jars), usd(o.revenue), usd(o.productCost), usd(o.fees), usd(o.shipping), usd(o.marginAfter), pct(o.marginAfterPct)].map((v, i) => (
                  <td key={i} style={{ fontSize: 12.5, color: INK, fontWeight: i === 5 ? 600 : 400, padding: '6px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', borderBottom: `1px solid ${GRID}` }}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {orders.length > 12 && (
        <button onClick={() => setShowAll(v => !v)} style={{ marginTop: 8, fontSize: 12, color: '#3d7684', background: 'none', border: 'none', cursor: 'pointer', ...FONT }}>
          {showAll ? 'Show fewer' : `Show all ${orders.length} orders`}
        </button>
      )}
    </div>
  )
}
