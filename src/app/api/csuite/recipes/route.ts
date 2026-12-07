import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { getDb } from '@/lib/db'
import { missingSections, promoteKeyword, sectionBody, withSections, withSeoReplaced } from '@/lib/recipeNotes'

export const dynamic = 'force-dynamic'

// The agents' door into Recipe Lab drafts (Kyle, 2026-12-07: every recipe needs Keywords, Tips, Considerations, an Instagram caption and 20 hashtags, and the
// draft recipes get backfilled). Same gate as /api/csuite/crm: the CSUITE_PUBLISH_SECRET bearer token, or a plain 404.
// What it can do:
// - list drafts with the required parts each one still lacks;
// - fill in the missing Keywords, Tips, Considerations, Instagram Caption and 20 Hashtags on DRAFT recipes only.
// - replace (Kyle, 2026-12-07, for text he has approved): overwrite ONLY the SEO Heading, the SEO Excerpt and the main (first) keyword
//   of DRAFT recipes. It returns what each field said before, so a change can be undone. A PUBLISHED recipe is changed only when
//   that item says allow_published: true, which the script sends only with --include-published (Kyle, 2026-12-07, for text he approved).
// It never touches a published recipe, never replaces other text, never changes status, and cannot delete.

const AGENTS = new Set(['chief-of-staff', 'cso', 'cmo', 'coo', 'cfo', 'cto', 'customer-officer', 'creative-director'])
const MAX = 50

function secretOk(req: NextRequest): boolean {
  const secret = process.env.CSUITE_PUBLISH_SECRET
  if (!secret || secret.length < 32) return false
  const sent = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(sent)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

interface In { op?: string; agent?: string; recipes?: { keywords_first?: string; allow_published?: boolean; id?: number; keywords?: string; tips?: string; considerations?: string; instagram_caption?: string; hashtags?: string; seo_heading?: string; seo_excerpt?: string }[] }

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  let x: In
  try { x = await req.json() } catch { return NextResponse.json({ error: 'Not JSON' }, { status: 400 }) }
  if (!AGENTS.has(x.agent ?? '')) return NextResponse.json({ error: 'agent must be one of: ' + [...AGENTS].join(', ') }, { status: 400 })
  const db = await getDb()

  if (x.op === 'list') {
    const rows = (await db.execute(`SELECT id, title, status, blend_used, tagline, notes FROM recipes ORDER BY id`)).rows
    return NextResponse.json({
      recipes: rows.map(r => ({ id: Number(r.id), title: String(r.title), status: String(r.status), blend: r.blend_used ? String(r.blend_used) : null, missing: missingSections(String(r.notes ?? ''), String(r.tagline ?? '')) })),
    })
  }

  if (x.op === 'backfill') {
    const list = x.recipes ?? []
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX) return NextResponse.json({ error: `recipes must be 1 to ${MAX} items` }, { status: 400 })
    const results: { id: number; result: string }[] = []
    for (const r of list) {
      const id = Number(r.id)
      if (!Number.isInteger(id)) { results.push({ id, result: 'skipped: bad id' }); continue }
      const row = (await db.execute({ sql: `SELECT status, tagline, notes FROM recipes WHERE id = ?`, args: [id] })).rows[0]
      if (!row) { results.push({ id, result: 'skipped: not found' }); continue }
      if (String(row.status) !== 'draft') { results.push({ id, result: 'skipped: not a draft' }); continue }
      const had = String(row.tagline ?? '').trim()
      const keywords = had ? had : String(r.keywords ?? '').trim()
      const notes = withSections(String(row.notes ?? ''), { tips: r.tips, considerations: r.considerations, instagram_caption: r.instagram_caption, hashtags: r.hashtags, seo_heading: r.seo_heading, seo_excerpt: r.seo_excerpt })
      await db.execute({ sql: `UPDATE recipes SET tagline = ?, notes = ? WHERE id = ?`, args: [keywords || null, notes, id] })
      const still = missingSections(notes, keywords)
      results.push({ id, result: still.length ? `saved, still missing: ${still.join(', ')}` : 'saved, complete' })
    }
    return NextResponse.json({ results })
  }

  if (x.op === 'replace') {
    const list = x.recipes ?? []
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX) return NextResponse.json({ error: `recipes must be 1 to ${MAX} items` }, { status: 400 })
    const results: { id: number; result: string; was?: { seo_heading: string; seo_excerpt: string; keywords: string } }[] = []
    for (const r of list) {
      const id = Number(r.id)
      if (!Number.isInteger(id)) { results.push({ id, result: 'skipped: bad id' }); continue }
      const row = (await db.execute({ sql: `SELECT status, tagline, notes FROM recipes WHERE id = ?`, args: [id] })).rows[0]
      if (!row) { results.push({ id, result: 'skipped: not found' }); continue }
      if (String(row.status) !== 'draft' && r.allow_published !== true) { results.push({ id, result: 'skipped: published (needs allow_published)' }); continue }
      const lead = String(r.keywords_first ?? '').trim()
      if (!lead && !String(r.seo_heading ?? '').trim() && !String(r.seo_excerpt ?? '').trim()) { results.push({ id, result: 'skipped: nothing to change' }); continue }
      const was = { seo_heading: sectionBody(String(row.notes ?? ''), 'SEO Heading'), seo_excerpt: sectionBody(String(row.notes ?? ''), 'SEO Excerpt'), keywords: String(row.tagline ?? '') }
      const notes = withSeoReplaced(String(row.notes ?? ''), { seo_heading: r.seo_heading, seo_excerpt: r.seo_excerpt })
      const keywords = lead ? promoteKeyword(was.keywords, lead) : was.keywords
      await db.execute({ sql: `UPDATE recipes SET tagline = ?, notes = ? WHERE id = ?`, args: [keywords || null, notes, id] })
      results.push({ id, result: 'replaced', was })
    }
    return NextResponse.json({ results })
  }

  return NextResponse.json({ error: 'op must be list, backfill or replace' }, { status: 400 })
}
