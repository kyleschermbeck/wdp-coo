import type { Client } from '@libsql/client'

// Instagram access tokens. A user token lasts 60 days at most and swapping it for another does not move the date,
// which is how the connection lapsed unnoticed. The token of the Facebook Page that owns the Instagram account,
// taken from a long-lived user token, has no end date, so that is the one we keep.

const GRAPH = 'https://graph.facebook.com/v22.0'

/** The live database skips the app's migrations, so the newer columns are added here before they are used. */
export async function ensureInstagramColumns(db: Client): Promise<void> {
  for (const column of ['last_validated_at TEXT', 'expires_at TEXT', 'token_kind TEXT']) {
    try { await db.execute(`ALTER TABLE instagram_config ADD COLUMN ${column}`) } catch { /* already there */ }
  }
}

async function graph<T>(path: string, params: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(`${GRAPH}/${path}?${new URLSearchParams(params).toString()}`)
    const json = await res.json()
    return res.ok && !json?.error ? json as T : null
  } catch { return null }
}

/** Swaps a user token for a 60-day one. Null when the app keys are missing or Meta refuses. */
export async function longLivedToken(token: string): Promise<string | null> {
  const appId = process.env.META_APP_ID
  const appSecret = process.env.META_APP_SECRET
  if (!appId || !appSecret) return null
  const data = await graph<{ access_token?: string }>('oauth/access_token', {
    grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: token,
  })
  return data?.access_token ?? null
}

/** The token of the Page linked to this Instagram account, if this user token can see one. */
export async function pageToken(userToken: string, igUserId: string): Promise<string | null> {
  const data = await graph<{ data?: Array<{ access_token?: string; instagram_business_account?: { id: string } }> }>('me/accounts', {
    fields: 'access_token,instagram_business_account', limit: '100', access_token: userToken,
  })
  return data?.data?.find(p => p.instagram_business_account?.id === igUserId)?.access_token ?? null
}

/** When Meta says the token ends: an ISO date, 'never', or null if it will not say. */
export async function tokenExpiry(token: string): Promise<string | null> {
  const appId = process.env.META_APP_ID
  const appSecret = process.env.META_APP_SECRET
  if (!appId || !appSecret) return null
  const data = await graph<{ data?: { expires_at?: number } }>('debug_token', {
    input_token: token, access_token: `${appId}|${appSecret}`,
  })
  const at = data?.data?.expires_at
  if (at === undefined) return null
  return at === 0 ? 'never' : new Date(at * 1000).toISOString()
}
