import { NextResponse } from 'next/server'

// Live price, status, and description changes are turned off in the app (Kyle, 2026-12-01).
// Storefront changes go through the site change workflow (ask Rosemary or Tess).
// To lock another field later, add its request key here.
export const LOCKED_SHOPIFY_FIELDS = ['price', 'compare_at_price', 'status', 'body_html'] as const

const FIELD_LABELS: Record<string, string> = {
  price: 'price',
  compare_at_price: 'compare-at price',
  status: 'status',
  body_html: 'description',
}

/** Returns the locked keys that are present in a request body (null counts as present). */
export function lockedFieldsIn(body: unknown): string[] {
  if (!body || typeof body !== 'object') return []
  const obj = body as Record<string, unknown>
  return LOCKED_SHOPIFY_FIELDS.filter(k => k in obj && obj[k] !== undefined)
}

/** HTTP 403 response naming the blocked fields. Nothing is saved when this is returned. */
export function shopifyEditLockedResponse(blocked: string[]) {
  const names = blocked.map(k => FIELD_LABELS[k] ?? k).join(', ')
  return NextResponse.json(
    {
      ok: false,
      code: 'shopify_edit_locked',
      blocked_fields: blocked,
      error: `Editing ${names} from the app is turned off. Changes to the live store go through the site change workflow (ask Rosemary or Tess). Nothing was saved.`,
    },
    { status: 403 },
  )
}
