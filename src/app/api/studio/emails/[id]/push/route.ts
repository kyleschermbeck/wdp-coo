import { NextRequest, NextResponse } from 'next/server'
import { studioDb } from '@/lib/studioDb'
import { getKlaviyoConfig, pushKlaviyoTemplate, uploadKlaviyoImage } from '@/lib/klaviyo'
import { bannerKey, brandCheck, renderEmail, renderText, type EmailBlock } from '@/lib/studioEmail'

// Pushes one Studio email to Klaviyo as a DRAFT TEMPLATE. Nothing is sent and no campaign is created.
// Kyle has to say so: the request must carry confirm: true (the button asks first).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json().catch(() => ({})) as { confirm?: boolean; bannerPng?: Record<string, string> }
  if (body.confirm !== true) return NextResponse.json({ error: 'Confirmation required. This creates a draft template in Klaviyo. It sends nothing.' }, { status: 400 })

  const db = await studioDb()
  const config = await getKlaviyoConfig(db)
  if (!config?.api_key) return NextResponse.json({ error: 'Klaviyo is not connected. Connect it in Settings first.' }, { status: 400 })

  const row = (await db.execute({ sql: `SELECT * FROM studio_emails WHERE id = ?`, args: [Number(id)] })).rows[0] as unknown as
    { id: number; name: string; subject: string; preheader: string; blocks: string; klaviyo_template_id: string | null } | undefined
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let blocks: EmailBlock[] = []
  try { blocks = JSON.parse(row.blocks) } catch { return NextResponse.json({ error: 'This draft is damaged.' }, { status: 400 }) }
  const meta = { subject: row.subject, preheader: row.preheader }

  // Never push an email that is missing its footer: Klaviyo needs the unsubscribe link.
  if (!blocks.some(b => b.type === 'footer')) return NextResponse.json({ error: 'Add the footer block first. It holds the unsubscribe link.' }, { status: 400 })
  const fixes = brandCheck(blocks, meta).filter(i => i.level === 'fix')

  try {
    // The campaign banner is drawn in the browser. Upload it once, and again only if its words change.
    for (const b of blocks) {
      if (b.type !== 'banner' || b.imageUrl?.trim() || (b.bannerUrl && b.bannerKey === bannerKey(b))) continue
      const png = body.bannerPng?.[b.id]?.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/)?.[1]
      if (!png || png.length > 4_000_000) return NextResponse.json({ error: 'The banner graphic did not draw. Reload the page and push again.' }, { status: 400 })
      b.bannerUrl = await uploadKlaviyoImage(config.api_key, `${row.name} banner`, new Uint8Array(Buffer.from(png, 'base64')))
      b.bannerKey = bannerKey(b)
      await db.execute({ sql: `UPDATE studio_emails SET blocks = ? WHERE id = ?`, args: [JSON.stringify(blocks), Number(id)] })
    }
    const result = await pushKlaviyoTemplate(config.api_key, {
      name: `[Studio] ${row.name}`,
      html: renderEmail(blocks, meta),
      text: renderText(blocks, meta),
      existingId: row.klaviyo_template_id,
    })
    await db.execute({ sql: `UPDATE studio_emails SET klaviyo_template_id = ?, klaviyo_pushed_at = datetime('now') WHERE id = ?`, args: [result.template_id, Number(id)] })
    return NextResponse.json({ ok: true, ...result, blocks, warnings: fixes.map(f => f.text) })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 })
  }
}
