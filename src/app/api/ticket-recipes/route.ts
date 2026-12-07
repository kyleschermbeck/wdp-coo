import { NextRequest, NextResponse } from 'next/server'
import { setTicketRecipe } from '@/lib/ticketRecipes'

export const dynamic = 'force-dynamic'

// POST { ticket, recipe, action: 'attach' | 'dismiss' }. Kyle's own tap on a ticket page (he is signed in).
// "dismiss" also covers removing an attached recipe, and keeps it from being suggested again.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null) as { ticket?: number; recipe?: number; action?: string } | null
  const ticket = Number(b?.ticket), recipe = Number(b?.recipe)
  if (!Number.isInteger(ticket) || ticket < 1 || !Number.isInteger(recipe) || (b?.action !== 'attach' && b?.action !== 'dismiss')) {
    return NextResponse.json({ error: 'ticket, recipe and action (attach or dismiss) are needed' }, { status: 400 })
  }
  try {
    await setTicketRecipe(ticket, recipe, b.action)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 })
  }
}
