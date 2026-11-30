export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  // On by default when running on Railway (it sets RAILWAY_ENVIRONMENT). Off locally so
  // dev servers never email. Override with DAILY_BRIEF_ENABLED=true or false.
  const flag = process.env.DAILY_BRIEF_ENABLED
  const enabled = flag === 'true' || (flag !== 'false' && !!process.env.RAILWAY_ENVIRONMENT)
  if (!enabled) return
  const { startDailyBriefScheduler } = await import('./lib/daily-brief')
  startDailyBriefScheduler()
}
