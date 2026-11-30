import { NextRequest, NextResponse } from 'next/server'
import { buildAndSendBrief } from '@/lib/daily-brief'

// Manual trigger for the emailed brief (sends one "[Test]" copy to the configured recipient).
// Allowed in development, or in production with header x-cron-secret matching CRON_SECRET.
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const isDev = process.env.NODE_ENV !== 'production'
  const authorized = isDev || (!!secret && req.headers.get('x-cron-secret') === secret)
  if (!authorized) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const r = await buildAndSendBrief({ test: true })
    return NextResponse.json({ ok: true, ...r })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
