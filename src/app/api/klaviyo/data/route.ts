import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'

export async function GET() {
  const db = await getDb()

  const lists = (await db.execute({sql: `
    SELECT klaviyo_id, name, profile_count
    FROM klaviyo_lists
    ORDER BY profile_count DESC
  `, args: []})).rows as unknown as { klaviyo_id: string; name: string; profile_count: number }[]

  const campaigns = (await db.execute({sql: `
    SELECT klaviyo_id, name, status, subject, from_email, send_time,
           recipients, opens, unique_opens, clicks, unique_clicks,
           revenue, unsubscribes, open_rate, click_rate
    FROM klaviyo_campaigns
    ORDER BY send_time DESC NULLS LAST
    LIMIT 15
  `, args: []})).rows as unknown as {
    klaviyo_id: string; name: string; status: string
    subject: string | null; from_email: string | null; send_time: string | null
    recipients: number | null; opens: number | null; unique_opens: number | null
    clicks: number | null; unique_clicks: number | null
    revenue: number | null; unsubscribes: number | null
    open_rate: number | null; click_rate: number | null
  }[]

  const flows = (await db.execute({sql: `
    SELECT klaviyo_id, name, status, trigger_type, updated
    FROM klaviyo_flows
    ORDER BY updated DESC NULLS LAST
  `, args: []})).rows as unknown as { klaviyo_id: string; name: string; status: string; trigger_type: string | null; updated: string | null }[]

  const metrics = (await db.execute({sql: `
    SELECT metric_name, value_30d
    FROM klaviyo_metrics
  `, args: []})).rows as unknown as { metric_name: string; value_30d: number }[]

  const metricMap: Record<string, number> = {}
  for (const m of metrics) metricMap[m.metric_name] = m.value_30d

  // Use the email list count as the primary subscriber figure.
  // Summing all lists double-counts subscribers who are on multiple lists.
  const emailList = lists.find(l => l.name.toLowerCase().includes('email'))
  const totalSubscribers = emailList?.profile_count ?? lists.reduce((s, l) => s + l.profile_count, 0)

  return NextResponse.json({
    lists,
    campaigns,
    flows,
    metrics: metricMap,
    total_subscribers: totalSubscribers,
  })
}
