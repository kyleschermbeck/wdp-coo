// Which orders count as real sales on the Money page. One rule set, used by the top row of numbers, the profit
// and loss, the COGS total, the margin summary and the giving card, so they all show the same orders
// (Kyle, 2026-12-23). Left out, with the reason shown wherever numbers are given:
//   test      Faire's test store, order 1053 (a test order), or a name with "test" in it
//   refunded  fully refunded or voided
//   cancelled restocked
//   sample    a $0 order (SAMPLES discount, or nothing was charged). Samples are a marketing cost, shown apart.
// A partial refund keeps the order and takes the refunded amount off its revenue.

export type LeftOutReason = 'test' | 'refunded' | 'cancelled' | 'sample'

export interface OrderRulesRow {
  order_number?: number | string | null
  order_name?: string | null
  financial_status?: string | null
  fulfillment_status?: string | null
  discount_codes?: string | null
  note_attributes?: string | null
  subtotal_price?: number | string | null
  current_subtotal_price?: number | string | null
  total_price?: number | string | null
  current_total_price?: number | string | null
}

const TEST_ORDER_NUMBERS = new Set([1053])

export function leftOutReason(o: OrderRulesRow): LeftOutReason | null {
  const name = o.order_name || `#${o.order_number ?? ''}`
  let attrs: { name: string; value: string }[] = []
  try { attrs = o.note_attributes ? JSON.parse(o.note_attributes) : [] } catch { /* empty */ }
  const store = attrs.find(a => a.name === 'Store name')?.value ?? ''
  if (TEST_ORDER_NUMBERS.has(Number(o.order_number)) || /test/i.test(name) || /faire test store/i.test(store)) return 'test'
  const status = String(o.financial_status ?? '').toLowerCase()
  if (status === 'refunded' || status === 'voided') return 'refunded'
  if (String(o.fulfillment_status ?? '') === 'restocked') return 'cancelled'
  let codes: { code?: string }[] = []
  try { codes = JSON.parse(o.discount_codes ?? '[]') } catch { /* empty */ }
  const sampleCode = codes.some(c => String(c.code ?? '').toUpperCase() === 'SAMPLES')
  const revenue = Number(o.current_subtotal_price ?? o.subtotal_price ?? 0)
  const charged = Number(o.current_total_price ?? o.total_price ?? 0)
  if (revenue === 0 && (sampleCode || charged === 0)) return 'sample'
  return null
}

export interface LeftOutCounts { test: number; refunded: number; cancelled: number; sample: number; total: number }

export function countLeftOut(orders: OrderRulesRow[]): LeftOutCounts {
  const c: LeftOutCounts = { test: 0, refunded: 0, cancelled: 0, sample: 0, total: 0 }
  for (const o of orders) {
    const r = leftOutReason(o)
    if (r) { c[r]++; c.total++ }
  }
  return c
}

/** "8 samples, 1 test, 1 refund" for a note under the numbers. */
export function leftOutText(c: LeftOutCounts): string {
  const parts: string[] = []
  if (c.sample) parts.push(`${c.sample} ${c.sample === 1 ? 'sample' : 'samples'}`)
  if (c.test) parts.push(`${c.test} test`)
  if (c.refunded) parts.push(`${c.refunded} ${c.refunded === 1 ? 'refund' : 'refunds'}`)
  if (c.cancelled) parts.push(`${c.cancelled} cancelled`)
  return parts.join(', ')
}
