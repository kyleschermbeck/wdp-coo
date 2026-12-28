import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getDb } from '@/lib/db'
import type { Client } from '@libsql/client'
import { readFileSync } from 'fs'
import { join } from 'path'
import { GET as supplyLevelsGET } from '@/app/api/inventory/supply-levels/route'
import { GET as packagingLevelsGET } from '@/app/api/inventory/packaging-levels/route'
import { GET as gaGET } from '@/app/api/google-analytics/data/route'

function getApiKey(): string | undefined {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY
  try {
    const content = readFileSync(join(process.cwd(), '.env.local'), 'utf-8')
    const match = content.match(/^ANTHROPIC_API_KEY=(.+)$/m)
    return match?.[1]?.trim()
  } catch { return undefined }
}

// ── Structured brief data extracted directly from DB (no AI cost) ──────────────
export interface BriefSection {
  icon: 'revenue' | 'inventory' | 'task' | 'email' | 'campaign' | 'project' | 'meta'
  color: 'positive' | 'warning' | 'alert' | 'neutral'
  label: string
  value: string
  meta?: string
}

export interface BriefData {
  sections: BriefSection[]
  question?: string
  chips: string[]
  date: string
  ga?: {
    sessions7d: number; pageViews7d: number; bounceRate: number
    avgSessionDurationFmt: string; topChannel: string | null
    topPages: Array<{ path: string; title: string; views: number }>
    trend: Array<{ date: string; sessions: number }>
  }
}

// Call sibling route handlers directly. A deployed (serverless) app cannot fetch itself on localhost.
async function callJson<T>(fn: () => Promise<Response>): Promise<T | null> {
  try {
    const res = await fn()
    return res.ok ? (await res.json()) as T : null
  } catch { return null }
}

// Home-production model: what matters is raw ingredients and packaging versus open orders,
// not finished-jar counts (those can go negative without being a problem).
async function getSupplyStatus(db: Client): Promise<{ short: string[]; toPack: number; available: boolean }> {
  const supplies = await callJson<Array<{ name: string; tbsp_on_hand: number | null; tbsp_needed: number; missing_data: boolean }>>(() => supplyLevelsGET())
  const packaging = await callJson<Array<{ name: string; units_on_hand: number; units_needed: number }>>(() => packagingLevelsGET())
  const short: string[] = []
  for (const s of supplies ?? []) {
    if (!s.missing_data && s.tbsp_needed > (s.tbsp_on_hand ?? 0)) short.push(`${s.name} (short ${Math.ceil(s.tbsp_needed - (s.tbsp_on_hand ?? 0))} tbsp)`)
  }
  for (const p of packaging ?? []) {
    if (p.units_needed > p.units_on_hand) short.push(`${p.name} (short ${p.units_needed - p.units_on_hand})`)
  }
  const toPack = ((await db.execute({sql: `
    SELECT COUNT(*) as count FROM shopify_orders
    WHERE (fulfillment_status IS NULL OR fulfillment_status IN ('unfulfilled', 'partial'))
      AND financial_status NOT IN ('voided', 'refunded')
  `, args: []})).rows[0] as unknown as { count: number }).count
  return { short, toPack, available: supplies !== null || packaging !== null }
}

async function buildBriefData(db: Client): Promise<BriefData> {
  const sections: BriefSection[] = []

  // Revenue (30d) — matches financials tab: exclude only voided/refunded orders
  const orders = (await db.execute({sql: `
    SELECT COUNT(*) as count, ROUND(SUM(total_price), 2) as revenue
    FROM shopify_orders
    WHERE financial_status NOT IN ('voided', 'refunded')
      AND created_at >= datetime('now', '-30 days')
  `, args: []})).rows[0] as unknown as { count: number; revenue: number | null } | undefined

  if (orders && (orders.revenue ?? 0) > 0) {
    // Week-over-week comparison
    const lastWeek = (await db.execute({sql: `
      SELECT ROUND(SUM(total_price), 2) as revenue
      FROM shopify_orders
      WHERE financial_status NOT IN ('voided', 'refunded')
        AND created_at >= datetime('now', '-14 days')
        AND created_at < datetime('now', '-7 days')
    `, args: []})).rows[0] as unknown as { revenue: number | null } | undefined
    const thisWeek = (await db.execute({sql: `
      SELECT ROUND(SUM(total_price), 2) as revenue
      FROM shopify_orders
      WHERE financial_status NOT IN ('voided', 'refunded')
        AND created_at >= datetime('now', '-7 days')
    `, args: []})).rows[0] as unknown as { revenue: number | null } | undefined

    const lw = lastWeek?.revenue ?? 0
    const tw = thisWeek?.revenue ?? 0
    const pct = lw > 0 ? Math.round(((tw - lw) / lw) * 100) : null
    const delta = pct !== null ? (pct >= 0 ? `↑ ${pct}% vs last week` : `↓ ${Math.abs(pct)}% vs last week`) : undefined

    sections.push({
      icon: 'revenue',
      color: pct !== null && pct < -15 ? 'warning' : 'positive',
      label: 'Revenue · Last 30 days',
      value: `$${(orders.revenue ?? 0).toLocaleString()}${delta ? `  ${delta}` : ''}`,
      meta: `${orders.count} orders · $${tw.toLocaleString()} this week`,
    })
  }

  // Supplies (raw ingredients + packaging) versus open orders
  const supply = await getSupplyStatus(db)
  if (supply.available) {
    sections.push({
      icon: 'inventory',
      color: supply.short.length > 0 ? 'alert' : 'positive',
      label: supply.short.length > 0 ? `Supplies · ${supply.short.length} short for open orders` : 'Supplies · covered for open orders',
      value: supply.short.length > 0
        ? supply.short.slice(0, 4).join(' · ') + (supply.short.length > 4 ? ` +${supply.short.length - 4} more` : '')
        : 'Ingredients and jars cover everything still to pack',
      meta: `${supply.toPack} order${supply.toPack === 1 ? '' : 's'} waiting to pack`,
    })
  }

  // Tasks — overdue and urgent
  const overdue = (await db.execute({sql: `SELECT COUNT(*) as count FROM tasks WHERE status != 'done' AND due_date < date('now')`, args: []})).rows[0] as unknown as { count: number }
  const urgentTasks = (await db.execute({sql: `SELECT title FROM tasks WHERE status != 'done' AND priority = 'urgent' ORDER BY created_at DESC LIMIT 3`, args: []})).rows as unknown as { title: string }[]
  const openCount = (await db.execute({sql: `SELECT COUNT(*) as count FROM tasks WHERE status != 'done'`, args: []})).rows[0] as unknown as { count: number }

  if (overdue.count > 0 || urgentTasks.length > 0) {
    sections.push({
      icon: 'task',
      color: overdue.count > 2 ? 'alert' : 'warning',
      label: overdue.count > 0
        ? `Tasks · ${overdue.count} overdue`
        : `Tasks · ${urgentTasks.length} urgent`,
      value: urgentTasks.length > 0
        ? urgentTasks.slice(0, 2).map(t => t.title).join(' · ')
        : `${overdue.count} task${overdue.count > 1 ? 's' : ''} past due date`,
      meta: `${openCount.count} total open tasks`,
    })
  }

  // Klaviyo email metrics (stored as 90-day counts, so derive rates)
  const kcount = async (like: string) => ((await db.execute({sql: `SELECT value_30d FROM klaviyo_metrics WHERE metric_name = ?`, args: [like]})).rows[0] as unknown as { value_30d: number } | undefined)?.value_30d ?? null
  const received = await kcount('Received Email')
  const opened = await kcount('Opened Email')
  const clicked = await kcount('Clicked Email')
  const listSize = (await db.execute({sql: `SELECT SUM(profile_count) as total FROM klaviyo_lists`, args: []})).rows[0] as unknown as { total: number | null } | undefined

  if (received && received > 0 && (opened !== null || clicked !== null)) {
    const openPct = opened !== null ? Math.round((opened / received) * 100) : null
    const clickPct = clicked !== null ? Math.round((clicked / received) * 1000) / 10 : null
    sections.push({
      icon: 'email',
      color: (openPct !== null && openPct < 30) ? 'warning' : 'neutral',
      label: 'Klaviyo · Email performance (90 days)',
      value: [
        openPct !== null ? `${openPct}% open rate` : null,
        clickPct !== null ? `${clickPct}% click rate` : null,
      ].filter(Boolean).join('  ·  '),
      meta: [`${received.toLocaleString()} emails delivered`, listSize?.total ? `${listSize.total.toLocaleString()} subscribers` : null].filter(Boolean).join(' · '),
    })
  }

  // Active projects snapshot — count ALL, display top 3 names
  const allActiveProjects = (await db.execute({sql: `
    SELECT p.name, COUNT(t.id) as task_count, SUM(CASE WHEN t.status='done' THEN 1 ELSE 0 END) as done_count
    FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
    WHERE p.status NOT IN ('complete','archived','completed')
    GROUP BY p.id ORDER BY p.created_at DESC
  `, args: []})).rows as unknown as { name: string; task_count: number; done_count: number }[]

  if (allActiveProjects.length > 0 && allActiveProjects.reduce((n, p) => n + p.task_count, 0) > 0) {
    const total = allActiveProjects.reduce((s, p) => s + p.task_count, 0)
    const done = allActiveProjects.reduce((s, p) => s + (p.done_count ?? 0), 0)
    const pct = total > 0 ? Math.round((done / total) * 100) : 0
    const topThree = allActiveProjects.slice(0, 3)
    sections.push({
      icon: 'project',
      color: 'neutral',
      label: `Projects · ${allActiveProjects.length} active`,
      value: `${done}/${total} tasks complete (${pct}%)`,
      meta: topThree.map(p => p.name).join(' · ') + (allActiveProjects.length > 3 ? ` +${allActiveProjects.length - 3} more` : ''),
    })
  }

  // Meta Ads snapshot
  const metaConfig = (await db.execute({sql: 'SELECT account_name FROM meta_ads_config LIMIT 1', args: []})).rows[0] as unknown as { account_name: string } | undefined
  if (metaConfig) {
    const campaigns = (await db.execute({sql: "SELECT name, COALESCE(effective_status, status) as status, spend, impressions, clicks, ctr, synced_at FROM meta_ads_campaigns ORDER BY spend DESC", args: []})).rows as unknown as Array<{
      name: string; status: string; spend: number; impressions: number; clicks: number; ctr: number | null; synced_at: string
    }>
    const totalSpend   = campaigns.reduce((s, c) => s + (c.spend ?? 0), 0)
    const activeCount  = campaigns.filter(c => c.status === 'ACTIVE').length
    const latestSync   = campaigns[0]?.synced_at

    if (campaigns.length > 0) {
      const topCampaign = campaigns[0]
      sections.push({
        icon: 'meta',
        color: activeCount > 0 ? 'neutral' : 'warning',
        label: `Meta Ads · ${activeCount} active campaign${activeCount !== 1 ? 's' : ''}`,
        value: `$${totalSpend.toLocaleString(undefined, { maximumFractionDigits: 0 })} spend · ${campaigns.length} total`,
        meta: topCampaign ? `Top: ${topCampaign.name.length > 28 ? topCampaign.name.slice(0, 26) + '…' : topCampaign.name}` : undefined,
      })
    } else {
      sections.push({
        icon: 'meta',
        color: 'neutral',
        label: 'Meta Ads · Connected',
        value: metaConfig.account_name ?? 'Weeknight Dinner Party',
        meta: latestSync ? undefined : 'No campaign data synced yet — ask Rose Mary to sync',
      })
    }
  }

  // Google Analytics — live 7-day website traffic snapshot
  let gaSnapshot: BriefData['ga'] | undefined
  try {
    const gaRes = await gaGET(new Request('http://internal/api/google-analytics/data?days=7'))
    if (gaRes.ok) {
      const gaData = await gaRes.json() as {
        summary: { sessions: number; pageViews: number; bounceRate: number; avgSessionDurationFmt: string }
        sources: Array<{ channel: string; sessions: number; pct: number }>
        pages: Array<{ path: string; title: string; views: number }>
        trend: Array<{ date: string; sessions: number; newUsers: number }>
      }
      gaSnapshot = {
        sessions7d:           gaData.summary.sessions,
        pageViews7d:          gaData.summary.pageViews,
        bounceRate:           gaData.summary.bounceRate,
        avgSessionDurationFmt: gaData.summary.avgSessionDurationFmt,
        topChannel:           gaData.sources[0]?.channel ?? null,
        topPages:             (gaData.pages ?? []).slice(0, 5),
        trend:                (gaData.trend ?? []).map(t => ({ date: t.date, sessions: t.sessions })),
      }
      sections.push({
        icon: 'campaign' as const,
        color: 'neutral',
        label: 'Website · Last 7 days',
        value: `${gaData.summary.sessions.toLocaleString()} sessions · ${gaData.summary.pageViews.toLocaleString()} page views`,
        meta: `${gaData.summary.bounceRate.toFixed(0)}% bounce · ${gaData.summary.avgSessionDurationFmt} avg · top: ${gaData.sources[0]?.channel ?? '—'}`,
      })
    }
  } catch { /* GA offline — skip */ }

  // Build smart chips based on what needs attention
  const chips: string[] = []
  if (urgentTasks.length > 0 || overdue.count > 0) chips.push('Walk me through urgent tasks')
  if (supply.short.length > 0) chips.push('Review supplies')
  chips.push("What's the biggest priority today?")
  chips.push('What does my website traffic look like?')
  chips.push('Weekly revenue summary')

  return {
    sections,
    chips: chips.slice(0, 4),
    date: new Date().toISOString().slice(0, 10),
    ga: gaSnapshot,
  }
}

export async function GET() {
  const db = await getDb()
  const row = (await db.execute({sql: `SELECT value, updated_at FROM settings_kv WHERE key = 'morning_brief'`, args: []})).rows[0] as
    unknown as | { value: string; updated_at: string }
    | undefined

  const today = new Date().toISOString().slice(0, 10)
  const briefDate = row?.updated_at?.slice(0, 10) ?? ''

  // Always return live structured data from DB (no AI cost)
  const briefData = await buildBriefData(db)

  // Also check for a stored question from last generation
  const storedData = (await db.execute({sql: `SELECT value FROM settings_kv WHERE key = 'morning_brief_data'`, args: []})).rows[0] as unknown as { value: string } | undefined
  if (storedData) {
    try {
      const parsed = JSON.parse(storedData.value) as { question?: string }
      if (parsed.question) briefData.question = parsed.question
    } catch { /* ignore */ }
  }

  return NextResponse.json({
    brief: row?.value ?? null,
    briefData,
    date: briefDate,
    generatedAt: row?.updated_at,
    stale: !row || briefDate !== today,
  })
}

export async function POST() {
  const db = await getDb()
  const apiKey = getApiKey()
  if (!apiKey) return NextResponse.json({ error: 'No API key configured' }, { status: 400 })

  const tasks = (await db.execute({sql: `
    SELECT t.title, t.status, t.priority, t.due_date, p.name as project_name
    FROM tasks t LEFT JOIN projects p ON t.project_id = p.id
    WHERE t.status != 'done'
    ORDER BY CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END
    LIMIT 20
  `, args: []})).rows

  const supplyStatus = await getSupplyStatus(db)

  const orderSummary = (await db.execute({sql: `
    SELECT COUNT(*) as orders, ROUND(SUM(total_price), 2) as revenue
    FROM shopify_orders
    WHERE financial_status NOT IN ('voided', 'refunded')
      AND created_at >= datetime('now', '-30 days')
  `, args: []})).rows[0]

  const projects = (await db.execute({sql: `
    SELECT p.name, p.status, COUNT(t.id) as task_count,
           SUM(CASE WHEN t.status='done' THEN 1 ELSE 0 END) as done_count
    FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
    WHERE p.status NOT IN ('complete', 'archived', 'completed')
    GROUP BY p.id
    ORDER BY p.created_at DESC
    LIMIT 8
  `, args: []})).rows

  const igConnected = (await db.execute({sql: 'SELECT username FROM instagram_config WHERE id = 1', args: []})).rows[0] as unknown as { username: string | null } | undefined
  const klaviyoLists = (await db.execute({sql: 'SELECT name, profile_count FROM klaviyo_lists ORDER BY profile_count DESC LIMIT 3', args: []})).rows
  const klaviyoMetrics = (await db.execute({sql: 'SELECT metric_name, value_30d FROM klaviyo_metrics ORDER BY updated_at DESC', args: []})).rows

  const dateStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  })

  const marketingParts: string[] = []
  if (igConnected?.username) marketingParts.push(`Instagram: @${igConnected.username} connected`)
  if ((klaviyoLists as unknown[]).length) marketingParts.push(`Email lists: ${JSON.stringify(klaviyoLists)}`)
  if ((klaviyoMetrics as unknown[]).length) marketingParts.push(`Email metrics (last 90 days): ${JSON.stringify(klaviyoMetrics)}`)

  const context = [
    `Date: ${dateStr}`,
    `Open tasks (${(tasks as unknown[]).length}): ${JSON.stringify(tasks)}`,
    `Raw ingredients and packaging short for open orders: ${supplyStatus.short.length ? JSON.stringify(supplyStatus.short) : 'none, all covered'}`,
    `Orders waiting to pack: ${supplyStatus.toPack}`,
    `Orders & revenue (last 30d): ${JSON.stringify(orderSummary)}`,
    `Active projects: ${JSON.stringify(projects)}`,
    ...(marketingParts.length ? [`Marketing: ${marketingParts.join(' | ')}`] : []),
  ].join('\n')

  const client = new Anthropic({ apiKey })

  // Generate narrative brief + a smart question for the action card
  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 700,
    system: `You are the AI COO for Weeknight Dinner Party — a premium spice blend brand sold DTC, wholesale, and online.

Generate two things:
1. A concise morning brief for the owner
2. A single smart follow-up question for the most important thing to act on

Format your response as JSON:
{
  "brief": "the narrative brief in markdown",
  "question": "A single specific question proposing the most important action right now"
}

About the owner: Kyle is a solo founder. His priorities are outreach, marketing, and partnerships. He wants to spend less time packing orders and on design work, so point him toward the highest-leverage outreach and marketing move, and flag anything that forces packing or design time. If raw materials, jars, labels, or packaging are running low, mention that first. Finished-jar counts going negative is not a concern. Do not mention finished-jar counts. Avoid em dashes.

For the brief: Be warm, specific, and actionable. Structure: **one punchy headline sentence** (no header), then **Today's Focus** (2-3 bullets), **Quick Wins** (1-2 bullets), **Looking Ahead** (one sentence). Under 200 words.

For the question: Make it actionable and specific. Examples: "Want me to pause the Summer Grilling campaign and reallocate the budget?" or "Should I draft the reorder email for SchermCo Jars now?"`,
    messages: [{ role: 'user', content: `Generate today's morning brief and action question from this data:\n\n${context}` }],
  })

  const rawText = response.content[0].type === 'text' ? response.content[0].text : '{}'
  let brief = rawText
  let question: string | undefined

  try {
    // Try to parse as JSON first
    const parsed = JSON.parse(rawText.replace(/^```json\n?/, '').replace(/\n?```$/, '')) as { brief?: string; question?: string }
    brief = parsed.brief ?? rawText
    question = parsed.question
  } catch {
    // Fallback: treat whole response as brief text
    brief = rawText
  }

  // Save narrative brief
  await db.execute({sql: `
    INSERT INTO settings_kv (key, value, updated_at) VALUES ('morning_brief', ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `, args: [brief]})

  // Build and save structured data with the AI-generated question
  const briefData = await buildBriefData(db)
  if (question) briefData.question = question

  await db.execute({sql: `
    INSERT INTO settings_kv (key, value, updated_at) VALUES ('morning_brief_data', ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `, args: [JSON.stringify(briefData)]})

  try {
    await db.execute({sql: 'INSERT INTO api_usage (operation, model, input_tokens, output_tokens) VALUES (?, ?, ?, ?)', args: ['morning_brief', 'claude-sonnet-4-6', response.usage.input_tokens, response.usage.output_tokens]})
  } catch { /* ignore */ }

  return NextResponse.json({
    brief,
    briefData,
    date: new Date().toISOString().slice(0, 10),
  })
}
