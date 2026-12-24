import type { Trend } from '@/lib/momentum'

// A focus card's headline number, the change against the same days last month, and six months of bars.
export function TrendBars({ trend, unit, money = false }: { trend: Trend; unit: string; money?: boolean }) {
  const fmt = (n: number) => money ? `$${Math.round(n).toLocaleString('en-US')}` : String(Math.round(n))
  const max = Math.max(1, ...trend.months.map(x => x.value))
  const diff = Math.round(trend.now) - Math.round(trend.before)
  const prev = trend.months[trend.months.length - 2]?.label
  const summary = trend.months.map(x => `${x.label} ${fmt(x.value)}`).join(', ')
  return (
    <>
      <div className="stat"><b>{fmt(trend.now)}</b><span>{unit} this month</span></div>
      <div className={`delta${diff > 0 ? ' up' : ''}`}>
        {diff === 0 ? `Level with the same days in ${prev}` : `${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))} vs same days in ${prev}`}
      </div>
      <div className="tbars" role="img" aria-label={`${unit} by month: ${summary}`}>
        {trend.months.map((x, i) => (
          <div className="tbar" key={x.key} title={`${x.label}${i === trend.months.length - 1 ? ' so far' : ''}: ${fmt(x.value)}`}>
            <span className="ttrack"><i style={{ height: `${x.value > 0 ? Math.max(6, (x.value / max) * 100) : 0}%`, animationDelay: `${i * 60}ms` }} /></span>
            <em>{x.label}</em>
          </div>
        ))}
      </div>
    </>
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
