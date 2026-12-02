'use client'

import { useEffect, useState } from 'react'
import type { BadgeKey } from './nav'

// Live counts for the navigation: items waiting on Kyle (from the published C-Suite snapshot)
// and products running low (from inventory). Both are plain reads.
export function useBadges(): Record<BadgeKey, number> {
  const [b, setB] = useState<Record<BadgeKey, number>>({ waiting: 0, inventory: 0 })
  useEffect(() => {
    fetch('/api/csuite/summary')
      .then(r => (r.ok ? r.json() : null))
      .then((d: { waiting?: number } | null) => { if (d) setB(p => ({ ...p, waiting: d.waiting ?? 0 })) })
      .catch(() => {})
    fetch('/api/inventory')
      .then(r => (r.ok ? r.json() : []))
      .then((rows: { status: string; is_bundle: number; shopify_qty: number; reorder_threshold: number }[]) => {
        const low = Array.isArray(rows) ? rows.filter(r => r.status === 'active' && !r.is_bundle && r.shopify_qty <= Math.floor(r.reorder_threshold * 0.5)).length : 0
        setB(p => ({ ...p, inventory: low }))
      })
      .catch(() => {})
  }, [])
  return b
}
