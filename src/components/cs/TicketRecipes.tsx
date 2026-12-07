'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { RecipeRef, RecipeSuggestion } from '@/lib/ticketRecipes'

// The Recipes card on a ticket page: recipes attached to the ticket, and recipes that look connected for Kyle to attach.

export function TicketRecipes({ ticket, attached, suggested }: { ticket: number; attached: RecipeRef[]; suggested: RecipeSuggestion[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const send = async (recipe: number, action: 'attach' | 'dismiss') => {
    setBusy(recipe); setErr(null)
    try {
      const r = await fetch('/api/ticket-recipes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket, recipe, action }) })
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not save')
      router.refresh()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const empty = attached.length === 0 && suggested.length === 0
  return (
    <section className="card">
      <h3 className="card-h"><span>Recipes</span><span className="card-a">{attached.length}</span></h3>
      {empty && <p className="empty">No recipe attached. One shows up here as a suggestion when a ticket looks connected to it.</p>}
      {attached.map(r => (
        <div className="item" key={r.id}>
          <div className="t"><Link href={`/recipes?open=${r.id}`}>{r.title}</Link><span className={`pill ${r.status === 'published' ? 'done' : 'todo'}`}>{r.status === 'published' ? 'Published' : 'Draft'}</span></div>
          <div className="acts"><button className="btn" disabled={busy === r.id} onClick={() => send(r.id, 'dismiss')}>Remove</button></div>
        </div>
      ))}
      {suggested.length > 0 && <div className="label" style={{ marginTop: attached.length ? 14 : 0 }}>Looks connected</div>}
      {suggested.map(r => (
        <div className="item" key={r.id}>
          <div className="t"><Link href={`/recipes?open=${r.id}`}>{r.title}</Link><span className={`pill ${r.status === 'published' ? 'done' : 'todo'}`}>{r.status === 'published' ? 'Published' : 'Draft'}</span></div>
          <div className="s"><span className="tx">{r.why}</span></div>
          <div className="acts">
            <button className="btn dark" disabled={busy === r.id} onClick={() => send(r.id, 'attach')}>Attach</button>
            <button className="btn" disabled={busy === r.id} onClick={() => send(r.id, 'dismiss')}>Not this one</button>
          </div>
        </div>
      ))}
      {err && <p className="err">{err}</p>}
    </section>
  )
}
