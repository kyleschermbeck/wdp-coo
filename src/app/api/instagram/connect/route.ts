import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { ensureInstagramColumns, longLivedToken, pageToken, tokenExpiry } from '@/lib/instagram'

export async function POST(request: Request) {
  const { access_token, ig_user_id } = await request.json()
  if (!access_token || !ig_user_id) {
    return NextResponse.json({ error: 'access_token and ig_user_id are required' }, { status: 400 })
  }

  // Verify credentials by fetching the account info
  const res = await fetch(
    `https://graph.facebook.com/v19.0/${ig_user_id}?fields=username,name,followers_count&access_token=${access_token}`
  )
  if (!res.ok) {
    const err = await res.json() as { error?: { message?: string } }
    return NextResponse.json({ error: err.error?.message ?? 'Invalid credentials' }, { status: 400 })
  }
  const account = await res.json() as { username?: string; name?: string }

  // Keep the Page token when there is one, since it does not expire. Otherwise the 60-day user token.
  const longLived = await longLivedToken(access_token)
  const userToken = longLived ?? access_token
  const page = await pageToken(userToken, ig_user_id)
  const finalToken = page ?? userToken
  const expiresAt = await tokenExpiry(finalToken)

  const db = await getDb()
  await ensureInstagramColumns(db)
  await db.execute({sql: `
    INSERT INTO instagram_config (id, access_token, ig_user_id, username, connected_at, last_validated_at, expires_at, token_kind)
    VALUES (1, ?, ?, ?, datetime('now'), datetime('now'), ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      access_token = excluded.access_token,
      ig_user_id = excluded.ig_user_id,
      username = excluded.username,
      connected_at = excluded.connected_at,
      last_validated_at = excluded.last_validated_at,
      expires_at = excluded.expires_at,
      token_kind = excluded.token_kind
  `, args: [finalToken, ig_user_id, account.username ?? null, expiresAt, page ? 'page' : 'user']})

  return NextResponse.json({ ok: true, username: account.username, long_lived: longLived !== null, expires_at: expiresAt })
}
