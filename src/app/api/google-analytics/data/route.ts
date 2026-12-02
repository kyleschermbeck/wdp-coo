import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { google } from 'googleapis'

interface GAConfig {
  property_id: string
  client_id: string
  client_secret: string
  access_token: string | null
  refresh_token: string | null
  token_expiry: number | null
  property_name: string | null
}

async function getConfig(): Promise<GAConfig | null> {
  const db = await getDb()
  return (await db.execute({sql: `SELECT property_id, client_id, client_secret, access_token, refresh_token, token_expiry, property_name
     FROM google_analytics_config WHERE id = 1`, args: []})).rows[0] as unknown as GAConfig | null
}

function fmtDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

async function getAccessToken(config: GAConfig): Promise<string> {
  // Return stored token if still valid (with 60s buffer)
  if (config.access_token && config.token_expiry && Date.now() < config.token_expiry - 60_000) {
    return config.access_token
  }
  if (!config.refresh_token) throw new Error('No refresh token — please reconnect')

  // Refresh using the OAuth2 client
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id:     config.client_id,
      client_secret: config.client_secret,
      refresh_token: config.refresh_token,
      grant_type:    'refresh_token',
    }),
  })
  const data = await res.json() as { access_token?: string; expires_in?: number; error?: string }
  if (!data.access_token) throw new Error(data.error ?? 'Token refresh failed')

  // Persist the refreshed token
  const expiry = data.expires_in ? Date.now() + data.expires_in * 1000 : null
  const db = await getDb()
  await db.execute({sql: 'UPDATE google_analytics_config SET access_token = ?, token_expiry = ? WHERE id = 1', args: [data.access_token, expiry]})

  return data.access_token
}

export async function GET(request: Request) {
  const config = await getConfig()
  if (!config?.refresh_token) {
    return NextResponse.json({ error: 'Google Analytics not connected' }, { status: 400 })
  }
  if (!config.property_id) {
    return NextResponse.json({ error: 'Property ID not set' }, { status: 400 })
  }

  const { searchParams } = new URL(request.url)
  const days = parseInt(searchParams.get('days') ?? '30', 10)
  const startDate = `${days}daysAgo`

  let accessToken: string
  try {
    accessToken = await getAccessToken(config)
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Auth failed' }, { status: 401 })
  }

  const auth = new google.auth.OAuth2(config.client_id, config.client_secret)
  auth.setCredentials({ access_token: accessToken, refresh_token: config.refresh_token })

  const ga = google.analyticsdata({ version: 'v1beta', auth })
  const prop = `properties/${config.property_id}`

  const apiErrors: string[] = []
  const [summaryRes, sourcesRes, pagesRes, trendRes, deviceRes, geoRes] = await Promise.allSettled([
    ga.properties.runReport({
      property: prop,
      requestBody: {
        dateRanges: [{ startDate, endDate: 'today' }],
        metrics: [
          { name: 'sessions' }, { name: 'newUsers' }, { name: 'totalUsers' },
          { name: 'screenPageViews' }, { name: 'bounceRate' },
          { name: 'averageSessionDuration' }, { name: 'conversions' }, { name: 'totalRevenue' },
        ],
      },
    }),
    ga.properties.runReport({
      property: prop,
      requestBody: {
        dateRanges: [{ startDate, endDate: 'today' }],
        dimensions: [{ name: 'sessionDefaultChannelGrouping' }],
        metrics: [{ name: 'sessions' }, { name: 'newUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: '10',
      },
    }),
    ga.properties.runReport({
      property: prop,
      requestBody: {
        dateRanges: [{ startDate, endDate: 'today' }],
        dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
        metrics: [{ name: 'screenPageViews' }, { name: 'averageSessionDuration' }],
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: '10',
      },
    }),
    ga.properties.runReport({
      property: prop,
      requestBody: {
        dateRanges: [{ startDate, endDate: 'today' }],
        dimensions: [{ name: 'date' }],
        metrics: [{ name: 'sessions' }, { name: 'newUsers' }],
        orderBys: [{ dimension: { dimensionName: 'date' } }],
      },
    }),
    ga.properties.runReport({
      property: prop,
      requestBody: {
        dateRanges: [{ startDate, endDate: 'today' }],
        dimensions: [{ name: 'deviceCategory' }],
        metrics: [{ name: 'sessions' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      },
    }),
    ga.properties.runReport({
      property: prop,
      requestBody: {
        dateRanges: [{ startDate, endDate: 'today' }],
        dimensions: [{ name: 'country' }],
        metrics: [{ name: 'sessions' }, { name: 'newUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: '10',
      },
    }),
  ])

  // Collect any API errors for debugging
  const results = { summaryRes, sourcesRes, pagesRes, trendRes, deviceRes, geoRes }
  for (const [name, res] of Object.entries(results)) {
    if (res.status === 'rejected') {
      const err = res.reason as { message?: string; errors?: unknown[] }
      apiErrors.push(`${name}: ${err?.message ?? JSON.stringify(err)}`)
    }
  }

  // Summary
  let summary = {
    sessions: 0, newUsers: 0, totalUsers: 0, pageViews: 0,
    bounceRate: 0, avgSessionDuration: 0, avgSessionDurationFmt: '0s',
    conversions: 0, revenue: 0,
  }
  if (summaryRes.status === 'fulfilled') {
    const v = summaryRes.value.data.rows?.[0]?.metricValues
    if (v) {
      const dur = parseFloat(v[5]?.value ?? '0')
      summary = {
        sessions:              parseInt(v[0]?.value ?? '0', 10),
        newUsers:              parseInt(v[1]?.value ?? '0', 10),
        totalUsers:            parseInt(v[2]?.value ?? '0', 10),
        pageViews:             parseInt(v[3]?.value ?? '0', 10),
        bounceRate:            parseFloat(v[4]?.value ?? '0') * 100,
        avgSessionDuration:    dur,
        avgSessionDurationFmt: fmtDuration(dur),
        conversions:           parseInt(v[6]?.value ?? '0', 10),
        revenue:               parseFloat(v[7]?.value ?? '0'),
      }
    }
  }

  // Traffic sources
  const sources: Array<{ channel: string; sessions: number; newUsers: number; pct: number }> = []
  if (sourcesRes.status === 'fulfilled') {
    const rows = sourcesRes.value.data.rows ?? []
    const total = rows.reduce((s, r) => s + parseInt(r.metricValues?.[0]?.value ?? '0', 10), 0)
    for (const row of rows) {
      const sess = parseInt(row.metricValues?.[0]?.value ?? '0', 10)
      sources.push({
        channel:  row.dimensionValues?.[0]?.value ?? 'Unknown',
        sessions: sess,
        newUsers: parseInt(row.metricValues?.[1]?.value ?? '0', 10),
        pct:      total > 0 ? Math.round((sess / total) * 100) : 0,
      })
    }
  }

  // Top pages
  const pages: Array<{ path: string; title: string; views: number; avgDurationFmt: string }> = []
  if (pagesRes.status === 'fulfilled') {
    for (const row of pagesRes.value.data.rows ?? []) {
      pages.push({
        path:           row.dimensionValues?.[0]?.value ?? '/',
        title:          row.dimensionValues?.[1]?.value ?? '',
        views:          parseInt(row.metricValues?.[0]?.value ?? '0', 10),
        avgDurationFmt: fmtDuration(parseFloat(row.metricValues?.[1]?.value ?? '0')),
      })
    }
  }

  // Daily trend
  const trend: Array<{ date: string; sessions: number; newUsers: number }> = []
  if (trendRes.status === 'fulfilled') {
    for (const row of trendRes.value.data.rows ?? []) {
      const raw = row.dimensionValues?.[0]?.value ?? ''
      trend.push({
        date:     `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`,
        sessions: parseInt(row.metricValues?.[0]?.value ?? '0', 10),
        newUsers: parseInt(row.metricValues?.[1]?.value ?? '0', 10),
      })
    }
  }

  // Devices
  const devices: Array<{ category: string; sessions: number; pct: number }> = []
  if (deviceRes.status === 'fulfilled') {
    const rows = deviceRes.value.data.rows ?? []
    const total = rows.reduce((s, r) => s + parseInt(r.metricValues?.[0]?.value ?? '0', 10), 0)
    for (const row of rows) {
      const sess = parseInt(row.metricValues?.[0]?.value ?? '0', 10)
      devices.push({
        category: row.dimensionValues?.[0]?.value ?? 'unknown',
        sessions: sess,
        pct: total > 0 ? Math.round((sess / total) * 100) : 0,
      })
    }
  }

  // Geo / country breakdown
  const locations: Array<{ country: string; sessions: number; newUsers: number; pct: number }> = []
  if (geoRes.status === 'fulfilled') {
    const rows = geoRes.value.data.rows ?? []
    const total = rows.reduce((s, r) => s + parseInt(r.metricValues?.[0]?.value ?? '0', 10), 0)
    for (const row of rows) {
      const sess = parseInt(row.metricValues?.[0]?.value ?? '0', 10)
      locations.push({
        country:  row.dimensionValues?.[0]?.value ?? 'Unknown',
        sessions: sess,
        newUsers: parseInt(row.metricValues?.[1]?.value ?? '0', 10),
        pct:      total > 0 ? Math.round((sess / total) * 100) : 0,
      })
    }
  }

  return NextResponse.json({
    summary, sources, pages, trend, devices, locations,
    property_name: config.property_name,
    days,
    ...(apiErrors.length > 0 ? { api_errors: apiErrors } : {}),
  })
}
