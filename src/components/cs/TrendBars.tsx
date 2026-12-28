'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, X } from 'lucide-react'
import { OrderSidebar } from '@/components/OrderSidebar'
import type { MonthDetail, OrderLine, Slice, Trend } from '@/lib/momentum'

// A focus card's headline number, the change against the same days last month, and six months of bars. Click a bar
// and what is behind that month opens in a sidebar (Kyle, 2026-12-26).

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const count = (n: number) => Math.round(n).toLocaleString('en-US')
const fullMonth = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const height = (value: number, max: number) => `${value > 0 ? Math.max(6, (value / max) * 100) : 0}%`

interface Props { trend: Trend; unit: string; title: string; area: string; money?: boolean }

export function TrendBars({ trend, unit, title, area, money: isMoney = false }: Props) {
  const [open, setOpen] = useState<string | null>(null)
  const fmt = isMoney ? money : count
  const max = Math.max(1, ...trend.months.map(x => x.value))
  const diff = Math.round(trend.now) - Math.round(trend.before)
  const prev = trend.months[trend.months.length - 2]?.label
  return (
    <>
      <div className="stat"><b>{fmt(trend.now)}</b><span>{unit} this month</span></div>
      <div className={`delta${diff > 0 ? ' up' : ''}`}>
        {diff === 0 ? `Level with the same days in ${prev}` : `${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))} vs same days in ${prev}`}
      </div>
      <div className="tbars">
        {trend.months.map((x, i) => (
          <button type="button" className={`tbar${open === x.key ? ' on' : ''}`} key={x.key} aria-haspopup="dialog"
            aria-label={`${title}, ${fullMonth(x.key)}: ${fmt(x.value)} ${unit}. See details`}
            title={`${x.label}${i === trend.months.length - 1 ? ' so far' : ''}: ${fmt(x.value)}`}
            onClick={() => setOpen(x.key)}>
            <span className="ttrack"><i style={{ height: height(x.value, max), animationDelay: `${i * 60}ms` }} /></span>
            <em>{x.label}</em>
          </button>
        ))}
      </div>
      {open && <MonthSide trend={trend} at={open} setAt={setOpen} unit={unit} title={title} area={area} isMoney={isMoney} />}
    </>
  )
}

function MonthSide({ trend, at, setAt, unit, title, area, isMoney }: {
  trend: Trend; at: string; setAt: (key: string | null) => void; unit: string; title: string; area: string; isMoney: boolean
}) {
  const [order, setOrder] = useState<OrderLine | null>(null)
  useEffect(() => {
    // Escape closes the order first, then the month.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (order != null) setOrder(null); else setAt(null) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [order, setAt])

  const fmt = isMoney ? money : count
  const i = trend.months.findIndex(x => x.key === at)
  const month = trend.months[i]
  if (!month) return null
  const x: MonthDetail = month.detail
  const current = i === trend.months.length - 1
  const prior = i > 0 ? trend.months[i - 1] : null
  // This month is compared over the same days; a finished month against the whole month before.
  const base = current ? trend.before : prior?.value ?? null
  const diff = base == null ? 0 : Math.round(month.value) - Math.round(base)
  const max = Math.max(1, ...trend.months.map(m => m.value))
  const weekMax = Math.max(1, ...x.weeks.map(w => w.value))
  const best = trend.months.reduce((a, b) => (b.value > a.value ? b : a))
  const finished = trend.months.slice(0, -1).filter(m => m.detail.orders > 0)
  const average = finished.length ? finished.reduce((sum, m) => sum + m.value, 0) / finished.length : 0
  const buyer = unit.includes('wholesale') ? 'shops' : 'customers'

  // Outside the card (which animates), but inside .cs so the screen's colors apply.
  return createPortal(
    <div className={`trend-portal ${area}`}>
      <div className="tk-scrim" onClick={() => setAt(null)} />
      <aside className="tk-side" role="dialog" aria-label={`${title} in ${fullMonth(month.key)}`}>
        <div className="tk-head">
          <span className="tk-title"><span className={`area ${area}`}>{title}</span><br />{fullMonth(month.key)}{current ? ' so far' : ''}</span>
          <button type="button" className="icon" aria-label="Close details" onClick={() => setAt(null)}><X size={18} /></button>
        </div>

        <div className="stat"><b>{fmt(month.value)}</b><span>{unit}</span></div>
        {base != null && prior && (
          <div className={`delta${diff > 0 ? ' up' : ''}`}>
            {diff === 0 ? 'Level with' : `${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))} vs`} {current ? `the same days in ${prior.label}` : prior.label}
          </div>
        )}

        <div className="tbars big">
          {trend.months.map(m => (
            <button type="button" className={`tbar${m.key === at ? ' on' : ''}`} key={m.key} aria-pressed={m.key === at} onClick={() => setAt(m.key)}>
              <b>{m.value > 0 ? fmt(m.value) : ''}</b>
              <span className="ttrack"><i style={{ height: height(m.value, max) }} /></span>
              <em>{m.label}</em>
            </button>
          ))}
        </div>
        <p className="td-note">
          {finished.length > 1 && `A usual month so far: ${fmt(average)}. `}
          {best.value > 0 && `Best: ${best.label}, ${fmt(best.value)}.`}
        </p>

        {x.orders === 0 ? <p className="empty">No orders this month.</p> : (
          <>
            <div className="td-tiles">
              <div><b>{count(x.orders)}</b><span>{x.orders === 1 ? 'order' : 'orders'}</span></div>
              <div><b>{count(x.jars)}</b><span>jars</span></div>
              <div><b>{money(x.revenue / x.orders)}</b><span>average order</span></div>
              <div><b>{x.newBuyers} / {x.returning}</b><span>new / returning {buyer}</span></div>
            </div>

            <section className="td-card">
              <h5>Week by week</h5>
              <div className="tbars weeks">
                {x.weeks.map(w => (
                  <div className="tbar" key={`${at}-${w.name}`}>
                    <b>{w.value > 0 ? fmt(w.value) : ''}</b>
                    <span className="ttrack"><i style={{ height: height(w.value, weekMax) }} /></span>
                    <em>{w.name}</em>
                  </div>
                ))}
              </div>
            </section>

            {x.channels.length > 1 && <Ranked key={`c${at}`} title="Where it was ordered" rows={x.channels} fmt={fmt} />}
            <Ranked key={`b${at}`} title="Top blends, in jars" rows={x.blends} fmt={count} />
            <Ranked key={`s${at}`} title={`Top ${buyer}`} rows={x.buyers} fmt={fmt} />

            <section className="td-card">
              <h5>Orders</h5>
              {x.list.map(o => (
                <button type="button" className="td-order" key={o.num} aria-haspopup="dialog" onClick={() => setOrder(o)}>
                  <span><b>{o.buyer}</b><small>{shortDay(o.day)} · {o.ref} · {o.channel}</small></span>
                  <span className="td-amt"><b>{money(o.value)}</b><small>{count(o.jars)} jars</small></span>
                  <ChevronRight size={14} aria-hidden />
                </button>
              ))}
              {x.orders > x.list.length && <p className="td-note">The newest {x.list.length} of {x.orders} orders.</p>}
            </section>
          </>
        )}
      </aside>
      {order != null && createPortal(
        // Above the month sidebar; closing it comes back to the month.
        <div style={{ position: 'relative', zIndex: 120 }}><OrderSidebar orderNumber={order.num} shop={order.buyer} onClose={() => setOrder(null)} /></div>,
        document.body,
      )}
    </div>,
    document.querySelector('.cs') ?? document.body,
  )
}

function Ranked({ title, rows, fmt }: { title: string; rows: Slice[]; fmt: (n: number) => string }) {
  if (!rows.length) return null
  const max = Math.max(1, ...rows.map(r => r.value))
  return (
    <section className="td-card">
      <h5>{title}</h5>
      {rows.map(r => (
        <div className="td-row" key={r.name}>
          <span className="td-name">{r.name}</span>
          <span className="td-val">{fmt(r.value)}</span>
          <span className="td-line"><i style={{ width: `${(r.value / max) * 100}%` }} /></span>
        </div>
      ))}
    </section>
  )
}

export function Progress({ done, total }: { done: number; total: number }) {
  if (total === 0) return null
  return (
    <span className="prog-row">
      <span className="prog-track"><i style={{ width: `${(done / total) * 100}%` }} /></span>
      <span className="prog-text">{done} of {total} steps</span>
    </span>
  )
}
