import { NextRequest, NextResponse } from 'next/server'
import { runDailyBriefIfDue } from '@/lib/daily-brief'

// Called by Vercel Cron (see vercel.json). Vercel has no always-on server, so a timer in the app cannot
// send the brief. The cron fires at 12:00 UTC (7am Eastern in winter, 8am in summer) and again at 14:00 UTC
// as a retry (A24). The once-per-day claim in settings_kv stops a second send: the retry only sends when the
// first attempt failed or never finished. Every attempt is recorded in daily_brief_log.
export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const isDev = process.env.NODE_ENV !== 'production'
  const bearerOk = !!secret && req.headers.get('authorization') === `Bearer ${secret}`
  // The login proxy lets this path through because Vercel Cron cannot sign in, so this check is the only gate.
  // It needs the CRON_SECRET bearer token. The old fallback that trusted a "vercel-cron" user agent is removed,
  // because anyone can fake that header. Vercel Cron sends the bearer token itself when CRON_SECRET is set.
  const force = new URL(req.url).searchParams.get('force') === '1'
  const allowed = isDev || bearerOk
  if (!allowed) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const result = await runDailyBriefIfDue({ force: force && (isDev || bearerOk) })
  return NextResponse.json(result, { status: result.status === 'failed' ? 500 : 200 })
}
