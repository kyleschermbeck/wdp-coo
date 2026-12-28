import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { getKlaviyoConfig } from '@/lib/klaviyo'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const db = await getDb()
  const config = await getKlaviyoConfig(db)
  if (!config) return NextResponse.json({ error: 'Klaviyo not configured' }, { status: 400 })

  const HEADERS = {
    'Authorization': `Klaviyo-API-Key ${config.api_key}`,
    'revision': '2024-10-15',
  }

  const [campaignRes, messagesRes] = await Promise.all([
    fetch(`https://a.klaviyo.com/api/campaigns/${id}/`, { headers: HEADERS }),
    fetch(`https://a.klaviyo.com/api/campaigns/${id}/campaign-messages/`, { headers: HEADERS }),
  ])
  if (!campaignRes.ok) return NextResponse.json({ error: `Klaviyo error ${campaignRes.status}` }, { status: 502 })

  const data = await campaignRes.json() as {
    data: { id: string; attributes: { name: string; status: string; send_time: string | null } }
  }

  const msgsData = messagesRes.ok ? await messagesRes.json() as {
    data: Array<{
      id: string
      attributes: {
        label?: string
        channel?: string
        content?: { subject?: string; preview_text?: string; from_label?: string; from_email?: string }
      }
    }>
  } : { data: [] }

  const messages = (msgsData.data ?? []).map(m => ({
    id: m.id,
    name: m.attributes.label ?? 'Message',
    status: 'sent',
    subject: m.attributes.content?.subject ?? null,
    preview_text: m.attributes.content?.preview_text ?? null,
    from_label: m.attributes.content?.from_label ?? null,
    from_email: m.attributes.content?.from_email ?? null,
  }))

  // The sync stores Klaviyo's own report for each campaign, so the detail view shows the same numbers as the list.
  const saved = (await db.execute({sql: 'SELECT recipients, unique_opens, unique_clicks FROM klaviyo_campaigns WHERE klaviyo_id = ?', args: [id]})).rows[0]
  const stats = { received: Number(saved?.recipients ?? 0), opened: Number(saved?.unique_opens ?? 0), clicked: Number(saved?.unique_clicks ?? 0) }

  return NextResponse.json({
    id: data.data.id,
    name: data.data.attributes.name,
    status: data.data.attributes.status,
    send_time: data.data.attributes.send_time,
    messages,
    stats,
  })
}
