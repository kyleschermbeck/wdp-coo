import type { Client } from '@libsql/client'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface KlaviyoConfig {
  id: number
  api_key: string
  account_name: string | null
  last_synced_at: string | null
}

export interface KlaviyoList {
  id: string
  name: string
  profile_count: number
}

export interface KlaviyoCampaign {
  id: string
  name: string
  status: string
  subject: string | null
  from_email: string | null
  send_time: string | null
}

export interface KlaviyoFlow {
  id: string
  name: string
  status: string
  trigger_type: string | null
  created: string | null
  updated: string | null
}

export interface KlaviyoMetricSummary {
  metric_name: string
  klaviyo_metric_id: string | null
  value_30d: number
}

export interface KlaviyoSyncResult {
  lists_synced: number
  campaigns_synced: number
  flows_synced: number
  metrics_synced: number
  account_name: string
  synced_at: string
}

// ─── Config ───────────────────────────────────────────────────────────────────

export async function getKlaviyoConfig(db: Client): Promise<KlaviyoConfig | null> {
  const row = (await db.execute({sql: 'SELECT * FROM klaviyo_config WHERE id = 1', args: []})).rows[0] as unknown as KlaviyoConfig | undefined
  return row ?? null
}

// ─── Fetch helper ─────────────────────────────────────────────────────────────

// KLAVIYO_API_BASE exists only so tests can point at a local stand-in. Production uses Klaviyo's own address.
const KLAVIYO_API = process.env.KLAVIYO_API_BASE || 'https://a.klaviyo.com/api'

function klaviyoFetch(apiKey: string, path: string, options: RequestInit = {}) {
  return fetch(`${KLAVIYO_API}${path}`, {
    ...options,
    headers: {
      'Authorization': `Klaviyo-API-Key ${apiKey}`,
      'revision': '2024-02-15',
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  })
}

// ─── Test connection ───────────────────────────────────────────────────────────

export async function testKlaviyoConnection(apiKey: string): Promise<{ id: string; name: string }> {
  const res = await klaviyoFetch(apiKey, '/accounts/')
  if (!res.ok) throw new Error(`Klaviyo connection failed (${res.status}): ${await res.text()}`)
  const data = await res.json() as {
    data: Array<{ id: string; attributes: { contact_information: { organization_name: string } } }>
  }
  const account = data.data[0]
  if (!account) throw new Error('No account found')
  return { id: account.id, name: account.attributes.contact_information.organization_name }
}

// ─── Fetch lists (with profile counts via per-list pagination) ────────────────

async function countListProfiles(apiKey: string, listId: string): Promise<number> {
  let count = 0
  let url = `/lists/${listId}/profiles/?page[size]=100&fields[profile]=id`
  while (url) {
    const res = await klaviyoFetch(apiKey, url.startsWith('/') ? url : url.replace('https://a.klaviyo.com/api', ''))
    if (!res.ok) break
    const data = await res.json() as { data: unknown[]; links: { next?: string | null } }
    count += data.data.length
    const next = data.links?.next
    if (!next) break
    // Extract path from absolute URL
    url = next.replace('https://a.klaviyo.com/api', '')
  }
  return count
}

export async function fetchKlaviyoLists(apiKey: string): Promise<KlaviyoList[]> {
  const res = await klaviyoFetch(apiKey, '/lists/?fields[list]=name')
  if (!res.ok) throw new Error(`Failed to fetch Klaviyo lists (${res.status}): ${await res.text()}`)
  const data = await res.json() as {
    data: Array<{ id: string; attributes: { name: string } }>
  }
  // Fetch profile count for each list (sequential to respect rate limits)
  const lists: KlaviyoList[] = []
  for (const l of data.data) {
    const profile_count = await countListProfiles(apiKey, l.id)
    lists.push({ id: l.id, name: l.attributes.name, profile_count })
  }
  return lists
}

// ─── Fetch campaigns ──────────────────────────────────────────────────────────

export async function fetchKlaviyoCampaigns(apiKey: string): Promise<KlaviyoCampaign[]> {
  const filter = encodeURIComponent("equals(messages.channel,'email')")
  const url = `/campaigns/?filter=${filter}&include=campaign-messages&fields%5Bcampaign%5D=name,status,send_time&fields%5Bcampaign-message%5D=content&sort=-created_at`
  const res = await klaviyoFetch(apiKey, url)
  if (!res.ok) throw new Error(`Failed to fetch Klaviyo campaigns (${res.status}): ${await res.text()}`)
  const data = await res.json() as {
    data: Array<{
      id: string
      attributes: { name: string; status: string; send_time: string | null }
      relationships: { 'campaign-messages': { data: Array<{ id: string }> } }
    }>
    included?: Array<{
      id: string; type: string
      attributes: { content?: { subject?: string; from_email?: string } }
    }>
  }
  const messageMap = new Map<string, { subject?: string; from_email?: string }>()
  for (const inc of data.included ?? []) {
    if (inc.type === 'campaign-message') {
      messageMap.set(inc.id, { subject: inc.attributes.content?.subject, from_email: inc.attributes.content?.from_email })
    }
  }
  return data.data.map(c => {
    const firstMsgId = c.relationships?.['campaign-messages']?.data?.[0]?.id
    const msg = firstMsgId ? messageMap.get(firstMsgId) : undefined
    return { id: c.id, name: c.attributes.name, status: c.attributes.status, subject: msg?.subject ?? null, from_email: msg?.from_email ?? null, send_time: c.attributes.send_time ?? null }
  })
}

// ─── Fetch flows ──────────────────────────────────────────────────────────────

export async function fetchKlaviyoFlows(apiKey: string): Promise<KlaviyoFlow[]> {
  const res = await klaviyoFetch(apiKey, `/flows/?fields%5Bflow%5D=name,status,trigger_type,created,updated&sort=-updated`)
  if (!res.ok) throw new Error(`Failed to fetch Klaviyo flows (${res.status}): ${await res.text()}`)
  const data = await res.json() as {
    data: Array<{
      id: string
      attributes: { name: string; status: string; trigger_type?: string; created?: string; updated?: string }
    }>
  }
  return data.data.map(f => ({
    id: f.id,
    name: f.attributes.name,
    status: f.attributes.status,
    trigger_type: f.attributes.trigger_type ?? null,
    created: f.attributes.created ?? null,
    updated: f.attributes.updated ?? null,
  }))
}

// ─── Profiles ─────────────────────────────────────────────────────────────────

export interface KlaviyoProfile {
  id: string
  email: string | null
  first_name: string | null
  last_name: string | null
  phone: string | null
  created: string | null
  updated: string | null
}

export async function fetchKlaviyoProfiles(apiKey: string): Promise<KlaviyoProfile[]> {
  const profiles: KlaviyoProfile[] = []
  let url = `/profiles/?fields%5Bprofile%5D=email,first_name,last_name,phone,created,updated&page%5Bsize%5D=100`
  while (url) {
    const res = await klaviyoFetch(apiKey, url.startsWith('/') ? url : url.replace('https://a.klaviyo.com/api', ''))
    if (!res.ok) break
    const data = await res.json() as {
      data: Array<{ id: string; attributes: { email?: string; first_name?: string; last_name?: string; phone?: string; created?: string; updated?: string } }>
      links: { next?: string | null }
    }
    for (const p of data.data) {
      profiles.push({ id: p.id, email: p.attributes.email ?? null, first_name: p.attributes.first_name ?? null, last_name: p.attributes.last_name ?? null, phone: p.attributes.phone ?? null, created: p.attributes.created ?? null, updated: p.attributes.updated ?? null })
    }
    const next = data.links?.next
    if (!next) break
    url = next.replace('https://a.klaviyo.com/api', '')
  }
  return profiles
}

export async function createKlaviyoCampaign(
  apiKey: string,
  params: {
    name: string
    channel: 'email' | 'sms'
    list_id: string
    subject?: string
    from_name?: string
    from_email?: string
    body?: string
  }
): Promise<{ campaign_id: string; message_id: string }> {
  const content = params.channel === 'email'
    ? { subject: params.subject ?? '', preview_text: '', from_name: params.from_name ?? 'Weeknight Dinner Party', from_email: params.from_email ?? '', reply_to_email: params.from_email ?? '' }
    : { body: params.body ?? '' }

  // Create campaign with message inline (API requires campaign-messages at creation time)
  const campaignRes = await klaviyoFetch(apiKey, '/campaigns/', {
    method: 'POST',
    body: JSON.stringify({
      data: {
        type: 'campaign',
        attributes: {
          name: params.name,
          audiences: { included: [params.list_id], excluded: [] },
          send_options: { use_smart_sending: true },
          send_strategy: { method: 'immediate' },
          tracking_options: { is_add_utm: false, utm_params: [] },
          'campaign-messages': {
            data: [{
              type: 'campaign-message',
              attributes: { channel: params.channel, label: params.name, content },
            }],
          },
        },
      },
    }),
  })
  if (!campaignRes.ok) throw new Error(`Failed to create campaign (${campaignRes.status}): ${await campaignRes.text()}`)
  const campaignData = await campaignRes.json() as {
    data: { id: string; relationships?: { 'campaign-messages'?: { data?: Array<{ id: string }> } } }
  }
  const campaign_id = campaignData.data.id
  const message_id = campaignData.data.relationships?.['campaign-messages']?.data?.[0]?.id ?? ''
  return { campaign_id, message_id }
}

// ─── Metric ids ───────────────────────────────────────────────────────────────
// Klaviyo refuses page[size] on /metrics/, and names must match exactly: "Clicked email to unsubscribe" is
// listed before "Clicked Email", and a text-message unsubscribe metric before the email one.

async function fetchMetricIds(apiKey: string): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  let path = '/metrics/?fields[metric]=name'
  while (path) {
    const res = await klaviyoFetch(apiKey, path)
    if (!res.ok) throw new Error(`Failed to fetch Klaviyo metrics (${res.status}): ${await res.text()}`)
    const data = await res.json() as { data: Array<{ id: string; attributes: { name: string } }>; links?: { next?: string | null } }
    for (const m of data.data) if (!map.has(m.attributes.name)) map.set(m.attributes.name, m.id)
    path = data.links?.next ? data.links.next.slice(data.links.next.indexOf('/metrics/')) : ''
  }
  return map
}

// ─── Email results ────────────────────────────────────────────────────────────
// Klaviyo's own campaign and flow reports, so the numbers match what Klaviyo shows. Each report endpoint only
// allows about two calls a minute, so a sync asks each one once. A refused report returns null and the sync
// keeps the numbers it already has instead of writing zeros over them.

interface ReportRow {
  groupings: { campaign_id?: string; flow_id?: string }
  statistics: Record<string, number>
}

export interface EmailTotals { delivered: number; opened: number; clicked: number; unsubscribed: number }

export function addUp(rows: ReportRow[]): EmailTotals & { recipients: number; opens: number; clicks: number; revenue: number } {
  const sum = (k: string) => rows.reduce((t, r) => t + (r.statistics[k] ?? 0), 0)
  return {
    recipients: sum('recipients'), delivered: sum('delivered'),
    opens: sum('opens'), opened: sum('opens_unique'),
    clicks: sum('clicks'), clicked: sum('clicks_unique'),
    revenue: sum('conversion_value'), unsubscribed: sum('unsubscribes'),
  }
}

async function fetchValuesReport(
  apiKey: string,
  kind: 'campaign' | 'flow',
  timeframe: 'last_90_days' | 'last_365_days',
  conversionMetricId: string,
): Promise<ReportRow[] | null> {
  const res = await klaviyoFetch(apiKey, `/${kind}-values-reports/`, {
    method: 'POST',
    headers: { revision: '2024-10-15' },
    body: JSON.stringify({
      data: {
        type: `${kind}-values-report`,
        attributes: {
          timeframe: { key: timeframe },
          conversion_metric_id: conversionMetricId,
          filter: 'equals(send_channel,"email")',
          statistics: ['recipients', 'delivered', 'opens', 'opens_unique', 'clicks', 'clicks_unique', 'conversion_value', 'unsubscribes'],
        },
      },
    }),
  })
  if (!res.ok) {
    console.warn(`[klaviyo] ${kind} report refused (${res.status}); keeping the last numbers`)
    return null
  }
  const data = await res.json() as { data: { attributes: { results: ReportRow[] } } }
  return data.data.attributes.results
}

// ─── Main sync ─────────────────────────────────────────────────────────────────

export async function syncKlaviyoData(db: Client): Promise<KlaviyoSyncResult> {
  const config = await getKlaviyoConfig(db)
  if (!config) throw new Error('Klaviyo not configured')
  const { api_key } = config

  // ── Account ──
  const account = await testKlaviyoConnection(api_key)
  await db.execute({sql: `UPDATE klaviyo_config SET account_name = ? WHERE id = 1`, args: [account.name]})

  // ── Lists ──
  const lists = await fetchKlaviyoLists(api_key)
  const upsertListSql = `INSERT INTO klaviyo_lists (klaviyo_id, name, profile_count) VALUES (?, ?, ?) ON CONFLICT(klaviyo_id) DO UPDATE SET name = excluded.name, profile_count = excluded.profile_count, synced_at = datetime('now')`
  for (const l of lists) await db.execute({ sql: upsertListSql, args: [l.id, l.name, l.profile_count] })

  // ── Campaigns ──
  const campaigns = await fetchKlaviyoCampaigns(api_key)
  const upsertCampaignSql = `INSERT INTO klaviyo_campaigns (klaviyo_id, name, status, subject, from_email, send_time) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(klaviyo_id) DO UPDATE SET name = excluded.name, status = excluded.status, subject = excluded.subject, from_email = excluded.from_email, send_time = excluded.send_time, synced_at = datetime('now')`
  for (const c of campaigns) await db.execute({ sql: upsertCampaignSql, args: [c.id, c.name, c.status, c.subject, c.from_email, c.send_time] })

  // ── Email results (campaigns) ──
  const metricIds = await fetchMetricIds(api_key)
  const placedOrderId = metricIds.get('Placed Order')
  const campaignRows = placedOrderId ? await fetchValuesReport(api_key, 'campaign', 'last_365_days', placedOrderId) : null
  if (campaignRows) {
    const updateSql = `UPDATE klaviyo_campaigns SET recipients = ?, opens = ?, unique_opens = ?, clicks = ?, unique_clicks = ?, revenue = ?, unsubscribes = ?, open_rate = ?, click_rate = ?, synced_at = datetime('now') WHERE klaviyo_id = ?`
    for (const c of campaigns) {
      const rows = campaignRows.filter(r => r.groupings.campaign_id === c.id)
      if (!rows.length) continue
      const t = addUp(rows)
      await db.execute({ sql: updateSql, args: [t.recipients, t.opens, t.opened, t.clicks, t.clicked, t.revenue, t.unsubscribed, t.delivered ? t.opened / t.delivered : 0, t.delivered ? t.clicked / t.delivered : 0, c.id] })
    }
  }

  // ── Flows ──
  const flows = await fetchKlaviyoFlows(api_key)
  const upsertFlowSql = `INSERT INTO klaviyo_flows (klaviyo_id, name, status, trigger_type, created, updated) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(klaviyo_id) DO UPDATE SET name = excluded.name, status = excluded.status, trigger_type = excluded.trigger_type, updated = excluded.updated, synced_at = datetime('now')`
  for (const f of flows) await db.execute({ sql: upsertFlowSql, args: [f.id, f.name, f.status, f.trigger_type, f.created, f.updated] })

  // ── Profiles + list memberships (fetch per list) ──
  const upsertProfileSql = `INSERT INTO klaviyo_profiles (klaviyo_id, email, first_name, last_name, phone, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(klaviyo_id) DO UPDATE SET email = excluded.email, first_name = excluded.first_name, last_name = excluded.last_name, phone = excluded.phone, updated = excluded.updated, synced_at = datetime('now')`
  const insertMembershipSql = `INSERT OR IGNORE INTO klaviyo_profile_lists (profile_id, list_id, list_name) VALUES (?, ?, ?)`
  await db.execute({ sql: 'DELETE FROM klaviyo_profile_lists', args: [] })
  for (const list of lists) {
    let url = `/lists/${list.id}/profiles/?fields%5Bprofile%5D=email,first_name,last_name,phone_number,created,updated&page%5Bsize%5D=100`
    while (url) {
      const r = await klaviyoFetch(api_key, url.startsWith('/') ? url : url.replace('https://a.klaviyo.com/api', ''))
      if (!r.ok) break
      const d = await r.json() as {
        data: Array<{
          id: string
          attributes: { email?: string; first_name?: string; last_name?: string; phone_number?: string; created?: string; updated?: string }
        }>
        links: { next?: string | null }
      }
      for (const p of d.data) {
        await db.execute({ sql: upsertProfileSql, args: [p.id, p.attributes.email ?? null, p.attributes.first_name ?? null, p.attributes.last_name ?? null, p.attributes.phone_number ?? null, p.attributes.created ?? null, p.attributes.updated ?? null] })
        await db.execute({ sql: insertMembershipSql, args: [p.id, list.id, list.name] })
      }
      const next = d.links?.next
      if (!next) break
      url = next.replace('https://a.klaviyo.com/api', '')
    }
  }

  // ── Email totals, last 90 days ──
  // The column is still called value_30d, but these cover 90 days: sends are about monthly, so 30 days is often empty.
  let metricsCount = 0
  const upsertMetricSql = `
    INSERT INTO klaviyo_metrics (metric_name, klaviyo_metric_id, value_30d)
    VALUES (?, ?, ?)
    ON CONFLICT(metric_name) DO UPDATE SET
      klaviyo_metric_id = excluded.klaviyo_metric_id, value_30d = excluded.value_30d, updated_at = datetime('now')
  `
  const save = async (name: string, metricId: string | null, value: number) => {
    await db.execute({ sql: upsertMetricSql, args: [name, metricId, value] })
    metricsCount++
  }

  if (campaignRows) {
    const since = Date.now() - 90 * 24 * 3600_000
    const recent = new Set(campaigns.filter(c => c.send_time && new Date(c.send_time).getTime() >= since).map(c => c.id))
    const t = addUp(campaignRows.filter(r => r.groupings.campaign_id && recent.has(r.groupings.campaign_id)))
    await save('Received Email', metricIds.get('Received Email') ?? null, t.delivered)
    await save('Opened Email', metricIds.get('Opened Email') ?? null, t.opened)
    await save('Clicked Email', metricIds.get('Clicked Email') ?? null, t.clicked)
    await save('Unsubscribed', metricIds.get('Unsubscribed from Email Marketing') ?? null, t.unsubscribed)
  }

  const flowRows = placedOrderId ? await fetchValuesReport(api_key, 'flow', 'last_90_days', placedOrderId) : null
  if (flowRows) {
    const t = addUp(flowRows)
    await save('Received Flow Email', null, t.delivered)
    await save('Opened Flow Email', null, t.opened)
    await save('Clicked Flow Email', null, t.clicked)
  }

  const now = new Date().toISOString()
  await db.execute({sql: `UPDATE klaviyo_config SET last_synced_at = ? WHERE id = 1`, args: [now]})

  return {
    lists_synced: lists.length,
    campaigns_synced: campaigns.length,
    flows_synced: flows.length,
    metrics_synced: metricsCount,
    account_name: account.name,
    synced_at: now,
  }
}


// ─── Templates (Studio) ───────────────────────────────────────────────────────
// Creates or updates a DRAFT TEMPLATE in Klaviyo's template library. A template is not a campaign and is never
// sent. Kyle opens it in Klaviyo, attaches it to a campaign and sends it himself.

export async function pushKlaviyoTemplate(
  apiKey: string,
  params: { name: string; html: string; text?: string; existingId?: string | null }
): Promise<{ template_id: string; updated: boolean }> {
  // Emails with marked text areas are saved so they can also be edited in Klaviyo's drag-and-drop editor.
  const editor_type = params.html.includes('data-klaviyo-region="true"') ? 'USER_DRAGGABLE' : 'CODE'
  const attributes = { name: params.name, editor_type, html: params.html, text: params.text ?? '' }
  const headers = { revision: '2024-10-15' }
  if (params.existingId) {
    const res = await klaviyoFetch(apiKey, `/templates/${params.existingId}/`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ data: { type: 'template', id: params.existingId, attributes: { name: params.name, html: params.html, text: params.text ?? '' } } }),
    })
    if (res.ok) return { template_id: params.existingId, updated: true }
    // The template was deleted in Klaviyo: fall through and make a fresh one.
    if (res.status !== 404) throw new Error(`Klaviyo refused the template update (${res.status}): ${(await res.text()).slice(0, 300)}`)
  }
  const res = await klaviyoFetch(apiKey, '/templates/', {
    method: 'POST',
    headers,
    body: JSON.stringify({ data: { type: 'template', attributes } }),
  })
  if (!res.ok) throw new Error(`Klaviyo refused the template (${res.status}): ${(await res.text()).slice(0, 300)}`)
  const data = await res.json() as { data: { id: string } }
  return { template_id: data.data.id, updated: false }
}

/** Adds a PNG to Klaviyo's image library and returns its address, for the drawn campaign banner. */
export async function uploadKlaviyoImage(apiKey: string, name: string, png: Uint8Array<ArrayBuffer>): Promise<string> {
  const form = new FormData()
  form.append('file', new Blob([png], { type: 'image/png' }), 'campaign-banner.png')
  form.append('name', name)
  const res = await fetch(`${KLAVIYO_API}/image-upload/`, {
    method: 'POST',
    headers: { Authorization: `Klaviyo-API-Key ${apiKey}`, revision: '2024-10-15', Accept: 'application/json' },
    body: form,
  })
  if (!res.ok) throw new Error(`Klaviyo refused the banner image (${res.status}): ${(await res.text()).slice(0, 300)}`)
  const data = await res.json() as { data: { attributes: { image_url: string } } }
  return data.data.attributes.image_url
}
