import { NextResponse } from 'next/server'
import { shopifyEditLockedResponse } from '@/lib/shopify-edit-lock'

// Edit lock (2026-12-01): live price changes from the app are turned off.
// This route used to push a variant price to Shopify. It now always returns 403
// so any old client or script gets a clear message instead of a live price change.
// Price changes go through the site change workflow (ask Rosemary or Tess).
// The previous implementation is in git history if the lock is ever lifted.
export async function PATCH(): Promise<NextResponse> {
  return shopifyEditLockedResponse(['price'])
}
