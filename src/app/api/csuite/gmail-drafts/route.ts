import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { getDb } from '@/lib/db'
import { createDraft, gmailAccountEmail } from '@/lib/gmail'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Puts outreach emails into Kyle's Gmail Drafts (ticket A31). It NEVER sends.
// Kyle gave standing approval on 2026-12-03 for agents to create drafts in hello@'s Gmail without
// asking each time; Kyle reviews and sends every draft himself.
// - Same gate as /api/csuite/publish: the CSUITE_PUBLISH_SECRET bearer token, or a plain 404.
// - Refuses unless the connected Gmail account is the expected one (hello@ by default).
// - Each draft has a key; a key already placed is skipped, so a re-run never makes duplicates.
// - Every placed draft is logged in gmail_draft_log with its ticket, prospect and source.

const EXPECTED_ACCOUNT = (process.env.GMAIL_DRAFTS_ACCOUNT || 'hello@weeknightdinnerparty.com').toLowerCase()
const MAX_DRAFTS = 25
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/

function secretOk(req: NextRequest): boolean {
  const secret = process.env.CSUITE_PUBLISH_SECRET
  if (!secret || secret.length < 32) return false
  const sent = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(sent)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

interface DraftIn { key: string; to: string; subject: string; body: string; ticket?: string; prospect?: string; source?: string }

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let input: { drafts?: DraftIn[]; dryRun?: boolean }
  try { input = await req.json() } catch { return NextResponse.json({ error: 'Not JSON' }, { status: 400 }) }
  const drafts = Array.isArray(input.drafts) ? input.drafts : []
  if (!drafts.length) return NextResponse.json({ error: 'No drafts' }, { status: 400 })
  if (drafts.length > MAX_DRAFTS) return NextResponse.json({ error: `At most ${MAX_DRAFTS} drafts per call` }, { status: 400 })
  for (const d of drafts) {
    if (typeof d?.key !== 'string' || !d.key.trim() || d.key.length > 200) return NextResponse.json({ error: 'Each draft needs a key' }, { status: 400 })
    if (typeof d.to !== 'string' || !EMAIL.test(d.to.trim())) return NextResponse.json({ error: `Bad address for ${d.key}` }, { status: 400 })
    if (typeof d.subject !== 'string' || !d.subject.trim() || d.subject.length > 300 || /[\r\n]/.test(d.subject)) return NextResponse.json({ error: `Bad subject for ${d.key}` }, { status: 400 })
    if (typeof d.body !== 'string' || !d.body.trim() || d.body.length > 20000) return NextResponse.json({ error: `Bad body for ${d.key}` }, { status: 400 })
  }

  let account: string | null
  try { account = await gmailAccountEmail() } catch (e) { return NextResponse.json({ error: 'Gmail check failed', detail: String(e).slice(0, 300) }, { status: 502 }) }
  if (!account) return NextResponse.json({ error: 'Gmail is not connected in the app' }, { status: 409 })
  if (account.toLowerCase() !== EXPECTED_ACCOUNT) {
    return NextResponse.json({ error: `Connected Gmail is ${account}, not ${EXPECTED_ACCOUNT}. No drafts were made.` }, { status: 409 })
  }

  const db = await getDb()
  await db.execute(`CREATE TABLE IF NOT EXISTS gmail_draft_log (
    key TEXT PRIMARY KEY,
    draft_id TEXT,
    to_address TEXT NOT NULL,
    subject TEXT NOT NULL,
    ticket TEXT,
    prospect TEXT,
    source TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`)

  const results: { key: string; status: 'placed' | 'skipped' | 'failed' | 'would place'; detail?: string }[] = []
  for (const d of drafts) {
    const seen = (await db.execute({ sql: `SELECT draft_id FROM gmail_draft_log WHERE key = ?`, args: [d.key] })).rows[0]
    if (seen) { results.push({ key: d.key, status: 'skipped', detail: 'already placed' }); continue }
    if (input.dryRun) { results.push({ key: d.key, status: 'would place' }); continue }
    try {
      const r = await createDraft(d.to.trim(), d.subject.trim(), d.body)
      await db.execute({
        sql: `INSERT INTO gmail_draft_log (key, draft_id, to_address, subject, ticket, prospect, source) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [d.key, r.draftId, d.to.trim(), d.subject.trim(), d.ticket ?? null, d.prospect ?? null, d.source ?? null],
      })
      results.push({ key: d.key, status: 'placed' })
    } catch (e) {
      results.push({ key: d.key, status: 'failed', detail: String(e).slice(0, 300) })
    }
  }
  return NextResponse.json({ account, results })
}
