import { NextRequest, NextResponse } from 'next/server'
import { runDailyBriefIfDue } from '@/lib/daily-brief'

// Called by Vercel Cron (see vercel.json). Vercel has no always-on server, so a timer in the app cannot
// send the brief. The cron fires once a day at 12:00 UTC: 7am Eastern in winter, 8am in summer. Both fall
// inside the send window, and the once-per-day claim in settings_kv stops a second send.
export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const isDev = process.env.NODE_ENV !== 'production'
  const bearerOk = !!secret && req.headers.get('authorization') === `Bearer ${secret}`
  const fromVercelCron = (req.headers.get('user-agent') ?? '').includes('vercel-cron')
  // Normal run: the secret, or (when no secret is set) Vercel Cron's user agent. Forced run: secret or dev only.
  const force = new URL(req.url).searchParams.get('force') === '1'
  const allowed = isDev || bearerOk || (!secret && fromVercelCron && !force)
  if (!allowed) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const result = await runDailyBriefIfDue({ force: force && (isDev || bearerOk) })
  return NextResponse.json(result, { status: result.status === 'failed' ? 500 : 200 })
}
