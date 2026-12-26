import { NextRequest, NextResponse } from 'next/server'
import { studioDb } from '@/lib/studioDb'

// Studio: links to Canva designs (title, link, kind, notes). Canva stays the editor; this is the shelf.
export async function GET() {
  const db = await studioDb()
  const rows = (await db.execute({ sql: `SELECT * FROM studio_designs ORDER BY id DESC`, args: [] })).rows
  return NextResponse.json(rows)
}

export async function POST(req: NextRequest) {
  const db = await studioDb()
  const body = await req.json() as { title?: string; url?: string; kind?: string; notes?: string }
  const title = String(body.title ?? '').trim()
  const url = String(body.url ?? '').trim()
  if (!title) return NextResponse.json({ error: 'Give the design a title.' }, { status: 400 })
  if (!/^https:\/\/([a-z0-9-]+\.)?canva\.(com|cn)\//i.test(url)) return NextResponse.json({ error: 'Paste a Canva link (it starts with https://www.canva.com/).' }, { status: 400 })
  const r = await db.execute({ sql: `INSERT INTO studio_designs (title, url, kind, notes) VALUES (?, ?, ?, ?)`, args: [title, url, String(body.kind ?? 'Other'), String(body.notes ?? '')] })
  const row = (await db.execute({ sql: `SELECT * FROM studio_designs WHERE id = ?`, args: [Number(r.lastInsertRowid)] })).rows[0]
  return NextResponse.json(row, { status: 201 })
}
