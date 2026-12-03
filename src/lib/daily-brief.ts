import { getDb } from '@/lib/db'
import { sendHtmlEmail } from '@/lib/gmail'
import { syncShopifyData } from '@/lib/shopify'
import { syncKlaviyoData } from '@/lib/klaviyo'
import { POST as generateBrief } from '@/app/api/morning-brief/route'

// Emails the morning brief once per day to the owner's business inbox.
// Runs inside the always-on server (see src/instrumentation.ts). Generation reuses the
// existing /api/morning-brief route over localhost, so the in-app brief and the email match.

const TZ = process.env.DAILY_BRIEF_TZ || 'America/New_York'
const TO = process.env.DAILY_BRIEF_TO || 'hello@weeknightdinnerparty.com'
const SEND_HOUR = Number(process.env.DAILY_BRIEF_HOUR ?? 7)
const RETRY_AFTER_MIN = 10
const MAX_ATTEMPTS = 3

function localNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')),
    label: new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date()),
  }
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function inline(s: string) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
}

function markdownToHtml(md: string) {
  const out: string[] = []
  let inList = false
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    if (bullet) {
      if (!inList) { out.push('<ul style="margin:6px 0 12px;padding-left:20px">'); inList = true }
      out.push(`<li style="margin:3px 0">${inline(bullet[1])}</li>`)
      continue
    }
    if (inList) { out.push('</ul>'); inList = false }
    if (!line.trim()) continue
    const h = line.match(/^#{1,4}\s+(.*)$/)
    if (h) { out.push(`<p style="margin:14px 0 4px;font-weight:700">${inline(h[1])}</p>`); continue }
    out.push(`<p style="margin:6px 0">${inline(line)}</p>`)
  }
  if (inList) out.push('</ul>')
  return out.join('\n')
}

interface Section { icon: string; color: string; label: string; value: string; meta?: string }

function renderEmail(brief: string, sections: Section[], label: string) {
  // Owner preference: inventory first.
  const ordered = [...sections].sort((a, b) => (a.icon === 'inventory' ? -1 : 0) - (b.icon === 'inventory' ? -1 : 0))
  const dot: Record<string, string> = { alert: '#c0392b', warning: '#d68910', positive: '#2e7d32', neutral: '#8a8a8a' }
  const rows = ordered.map(s => `
    <tr><td style="padding:8px 0;border-top:1px solid #eee;vertical-align:top">
      <span style="color:${dot[s.color] ?? dot.neutral}">&#9679;</span>
      <strong>${esc(s.label)}</strong><br>
      <span>${esc(s.value)}</span>
      ${s.meta ? `<br><span style="color:#777;font-size:13px">${esc(s.meta)}</span>` : ''}
    </td></tr>`).join('')
  return `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:620px;margin:0 auto;color:#222;font-size:15px;line-height:1.5">
    <p style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#888;margin:0 0 4px">Weeknight Dinner Party &middot; Daily brief</p>
    <p style="font-size:18px;font-weight:700;margin:0 0 10px">${esc(label)}</p>
    ${markdownToHtml(brief)}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px">${rows}</table>
    <p style="color:#999;font-size:12px;margin-top:18px">Sent automatically by the WDP COO tool. Reply to this thread to talk it through with your team.</p>
  </div>`
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms / 1000}s`)), ms))])
}

export async function buildAndSendBrief(opts: { test?: boolean } = {}) {
  // Best-effort data refresh (the same syncs the app runs when its pages load), in parallel with a cap
  // so a serverless function stays inside its time limit.
  const db = await getDb()
  const syncs = await Promise.allSettled([withTimeout(syncShopifyData(db), 20_000), withTimeout(syncKlaviyoData(db), 20_000)])
  syncs.forEach((r, i) => { if (r.status === 'rejected') console.warn('[daily-brief] sync skipped', i === 0 ? 'shopify' : 'klaviyo', String(r.reason)) })
  const res = await generateBrief()
  const data = await res.json() as { brief?: string; briefData?: { sections: Section[] }; error?: string }
  if (!res.ok) throw new Error(data.error ?? `brief generation failed (${res.status})`)
  if (!data.brief) throw new Error('brief generation returned no text')
  const { label } = localNow()
  const html = renderEmail(data.brief, data.briefData?.sections ?? [], label)
  const subject = `${opts.test ? '[Test] ' : ''}WDP daily brief: ${label}`
  await sendHtmlEmail(TO, subject, html)
  return { to: TO, subject }
}

type Row = { value: string; age_min: number } | undefined

async function claimToday(date: string): Promise<boolean> {
  const db = await getDb()
  const key = `daily_brief_sent:${date}`
  const ins = await db.execute({ sql: `INSERT OR IGNORE INTO settings_kv (key, value, updated_at) VALUES (?, 'sending:1', datetime('now'))`, args: [key] })
  if (ins.rowsAffected > 0) return true
  const row = (await db.execute({
    sql: `SELECT value, (julianday('now') - julianday(updated_at)) * 1440 AS age_min FROM settings_kv WHERE key = ?`, args: [key],
  })).rows[0] as unknown as Row
  if (!row || row.value === 'sent') return false
  const attempt = Number(row.value.split(':')[1] ?? 1)
  if (row.age_min < RETRY_AFTER_MIN || attempt >= MAX_ATTEMPTS) return false
  const upd = await db.execute({
    sql: `UPDATE settings_kv SET value = ?, updated_at = datetime('now') WHERE key = ? AND value = ?`,
    args: [`sending:${attempt + 1}`, key, row.value],
  })
  return upd.rowsAffected > 0
}

// Every send attempt is written here (A24), so a failed brief can be explained without a log search.
// The live database skips initSchema, so the table is created on first use.
async function logAttempt(date: string, attempt: string, status: 'sent' | 'failed', detail: string) {
  try {
    const db = await getDb()
    await db.execute({ sql: `CREATE TABLE IF NOT EXISTS daily_brief_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      status TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`, args: [] })
    await db.execute({
      sql: `INSERT INTO daily_brief_log (date, attempt, status, detail) VALUES (?, ?, ?, ?)`,
      args: [date, Number(attempt) || 1, status, detail.slice(0, 1000)],
    })
  } catch (e) {
    console.error('[daily-brief] could not write the attempt log', String(e))
  }
}

async function mark(date: string, value: string) {
  const db = await getDb()
  await db.execute({ sql: `UPDATE settings_kv SET value = ?, updated_at = datetime('now') WHERE key = ?`, args: [value, `daily_brief_sent:${date}`] })
}

export async function runDailyBriefIfDue(opts: { force?: boolean } = {}): Promise<{ status: 'sent' | 'skipped' | 'failed'; detail: string }> {
  const { date, hour } = localNow()
  // Send from 7am, with a catch-up window until noon after a restart or a late cron. force skips the window only.
  if (!opts.force && (hour < SEND_HOUR || hour >= 12)) return { status: 'skipped', detail: `outside the send window (${hour}:00 ${TZ})` }
  if (!(await claimToday(date))) return { status: 'skipped', detail: 'already sent today, or a retry is not due yet' }
  const db = await getDb()
  const attempt = ((await db.execute({ sql: `SELECT value FROM settings_kv WHERE key = ?`, args: [`daily_brief_sent:${date}`] })).rows[0] as unknown as { value: string }).value.split(':')[1]
  try {
    const r = await buildAndSendBrief()
    await mark(date, 'sent')
    await logAttempt(date, attempt, 'sent', `${r.to}: ${r.subject}`)
    console.log(`[daily-brief] sent to ${r.to}: ${r.subject}`)
    return { status: 'sent', detail: `${r.to}: ${r.subject}` }
  } catch (e) {
    await mark(date, `failed:${attempt}`)
    await logAttempt(date, attempt, 'failed', e instanceof Error ? (e.stack ?? e.message) : String(e))
    console.error('[daily-brief] failed', String(e))
    return { status: 'failed', detail: String(e) }
  }
}

export function startDailyBriefScheduler() {
  const g = globalThis as unknown as { __dailyBrief?: boolean }
  if (g.__dailyBrief) return
  g.__dailyBrief = true
  console.log(`[daily-brief] scheduler on: ${SEND_HOUR}:00 ${TZ} to ${TO}`)
  const timer = setInterval(() => { runDailyBriefIfDue().catch(e => console.error('[daily-brief] tick', String(e))) }, 60_000)
  timer.unref?.()
}
