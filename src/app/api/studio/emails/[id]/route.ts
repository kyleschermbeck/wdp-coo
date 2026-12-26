import { NextRequest, NextResponse } from 'next/server'
import { studioDb } from '@/lib/studioDb'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await studioDb()
  const row = (await db.execute({ sql: `SELECT * FROM studio_emails WHERE id = ?`, args: [Number(id)] })).rows[0]
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(row)
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await studioDb()
  const body = await req.json() as { name?: string; subject?: string; preheader?: string; blocks?: unknown }
  if (!Array.isArray(body.blocks)) return NextResponse.json({ error: 'blocks must be a list' }, { status: 400 })
  const r = await db.execute({
    sql: `UPDATE studio_emails SET name = ?, subject = ?, preheader = ?, blocks = ?, updated_at = datetime('now') WHERE id = ?`,
    args: [String(body.name ?? '').trim() || 'Untitled email', String(body.subject ?? ''), String(body.preheader ?? ''), JSON.stringify(body.blocks), Number(id)],
  })
  if (!r.rowsAffected) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const row = (await db.execute({ sql: `SELECT * FROM studio_emails WHERE id = ?`, args: [Number(id)] })).rows[0]
  return NextResponse.json(row)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await studioDb()
  await db.execute({ sql: `DELETE FROM studio_emails WHERE id = ?`, args: [Number(id)] })
  return NextResponse.json({ ok: true })
}
