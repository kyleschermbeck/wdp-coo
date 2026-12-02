import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { getDb } from '@/lib/db'
import { SNAPSHOT_TABLE_SQL } from '@/lib/csuite'

export const dynamic = 'force-dynamic'

// Version 2 carries every document's text, so it can be a few hundred KB. Vercel caps a request at 4.5 MB.
const MAX_BYTES = 4_000_000

// Receives the C-Suite snapshot from Rosemary's publish script and stores it as one row.
// The login proxy lets this path through (a script cannot sign in), so this route is its own gate:
// - It needs the CSUITE_PUBLISH_SECRET bearer token. No secret set, or a wrong one, gets a plain 404.
// - It can only write the one csuite_snapshots row. It cannot read or change any other data.
function secretOk(req: NextRequest): boolean {
  const secret = process.env.CSUITE_PUBLISH_SECRET
  if (!secret || secret.length < 32) return false
  const sent = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(sent)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const text = await req.text()
  if (text.length > MAX_BYTES) return NextResponse.json({ error: 'Too large' }, { status: 413 })

  let snap: unknown
  try { snap = JSON.parse(text) } catch { return NextResponse.json({ error: 'Not JSON' }, { status: 400 }) }
  const s = snap as { version?: number; generatedAt?: string; priorities?: unknown; actions?: unknown; approvals?: unknown }
  if ((s?.version !== 1 && s?.version !== 2) || typeof s.generatedAt !== 'string' || !Array.isArray(s.priorities) || !Array.isArray(s.actions) || !Array.isArray(s.approvals)) {
    return NextResponse.json({ error: 'Not a C-Suite snapshot' }, { status: 400 })
  }

  const db = await getDb()
  await db.execute(SNAPSHOT_TABLE_SQL)
  await db.execute({
    sql: "INSERT INTO csuite_snapshots (key, json, published_at) VALUES ('today', ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, published_at = excluded.published_at",
    args: [text, s.generatedAt],
  })
  return NextResponse.json({ ok: true, publishedAt: s.generatedAt })
}
