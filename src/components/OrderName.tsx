'use client'

import { useSyncExternalStore } from 'react'

// Shows an order the way Shopify and Faire name it (Kyle, 2026-12-02): "#13109001" for a site
// order, "#K2RZFJBRG3" for a Faire order, instead of the internal order number (1090, 1088).
// Names arrive with the Shopify sync; until an order has one, it falls back to "#<number>".

type Names = Record<string, string>
let names: Names | null = null
let pending: Promise<void> | null = null
const listeners = new Set<() => void>()

function load() {
  if (!pending) {
    pending = fetch('/api/inventory/order-names')
      .then(r => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((m: Names) => { names = m; listeners.forEach(l => l()) })
  }
  return pending
}

/** Call after a Shopify sync so new names show. */
export function refreshOrderNames() { pending = null; void load() }

function subscribe(cb: () => void) { listeners.add(cb); void load(); return () => { listeners.delete(cb) } }

export function useOrderNames(): Names | null {
  return useSyncExternalStore(subscribe, () => names, () => null)
}

export function orderLabel(map: Names | null, n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === '') return '#…'
  return map?.[String(n)] ?? `#${n}`
}

export function OrderName({ n }: { n: number | string | null | undefined }) {
  const map = useOrderNames()
  return <>{orderLabel(map, n)}</>
}
