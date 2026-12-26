import { NextRequest, NextResponse } from 'next/server'
import { studioDb } from '@/lib/studioDb'
import { starterBlocks } from '@/lib/studioEmail'

// Studio email drafts. List (newest first) and create.
export async function GET() {
  try {
    const db = await studioDb()
    const rows = (await db.execute({ sql: `SELECT id, name, subject, preheader, blocks, klaviyo_template_id, klaviyo_pushed_at, updated_at FROM studio_emails ORDER BY updated_at DESC, id DESC`, args: [] })).rows
    return NextResponse.json(rows)
  } catch (e) {
    console.error('studio emails:', e)
    return NextResponse.json({ error: `Database: ${e instanceof Error ? e.message : 'unknown error'}` }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const db = await studioDb()
  const body = await req.json().catch(() => ({})) as { name?: string; subject?: string; preheader?: string; blocks?: unknown }
  const name = String(body.name ?? '').trim() || 'Untitled email'
  const blocks = Array.isArray(body.blocks) ? body.blocks : starterBlocks()
  const r = await db.execute({
    sql: `INSERT INTO studio_emails (name, subject, preheader, blocks) VALUES (?, ?, ?, ?)`,
    args: [name, String(body.subject ?? ''), String(body.preheader ?? ''), JSON.stringify(blocks)],
  })
  const row = (await db.execute({ sql: `SELECT * FROM studio_emails WHERE id = ?`, args: [Number(r.lastInsertRowid)] })).rows[0]
  return NextResponse.json(row, { status: 201 })
}
