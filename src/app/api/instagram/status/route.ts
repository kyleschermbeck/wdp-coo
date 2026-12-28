import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { ensureInstagramColumns, longLivedToken, tokenExpiry } from '@/lib/instagram'

interface IgConfig {
  access_token: string
  ig_user_id: string
  username: string | null
  connected_at: string
  last_validated_at: string | null
  expires_at: string | null
  token_kind: string | null
}

export async function GET() {
  const db = await getDb()

  await ensureInstagramColumns(db)

  const config = (await db.execute({sql: 'SELECT access_token, ig_user_id, username, connected_at, last_validated_at, expires_at, token_kind FROM instagram_config WHERE id = 1', args: []})).rows[0] as unknown as IgConfig | undefined

  if (!config) return NextResponse.json({ connected: false })

  const connected = (extra: Record<string, unknown> = {}) => NextResponse.json({
    connected: true, username: config.username, ig_user_id: config.ig_user_id,
    connected_at: config.connected_at, expires_at: config.expires_at, ...extra,
  })

  // Only validate against the API once every 12 hours to avoid latency on every page load
  const now = Date.now()
  const lastValidated = config.last_validated_at ? new Date(config.last_validated_at + ' UTC').getTime() : 0
  if ((now - lastValidated) / (1000 * 60 * 60) <= 12) return connected()

  // A Page token has no end date and is never swapped. A user token is re-exchanged after a week.
  const canSwap = config.token_kind !== 'page'
  const store = async (token: string) => db.execute({
    sql: "UPDATE instagram_config SET access_token = ?, expires_at = ?, connected_at = datetime('now'), last_validated_at = datetime('now') WHERE id = 1",
    args: [token, await tokenExpiry(token)],
  })

  try {
    const res = await fetch(`https://graph.facebook.com/v22.0/${config.ig_user_id}?fields=id&access_token=${config.access_token}`)

    if (!res.ok) {
      const body = await res.json().catch(() => null) as { error?: { code?: number } } | null
      // 190 is Meta's "this token no longer works". Anything else is a passing fault: say nothing has changed.
      if (body?.error?.code !== 190) return connected()

      const recovered = canSwap ? await longLivedToken(config.access_token) : null
      if (recovered) {
        await store(recovered)
        return connected()
      }
      // Cleared, not stamped: a stamp would make the next check within 12 hours report "connected" again.
      await db.execute({sql: 'UPDATE instagram_config SET last_validated_at = NULL WHERE id = 1', args: []})
      return NextResponse.json({ connected: false, reason: 'token_expired', ig_user_id: config.ig_user_id, username: config.username })
    }

    const daysSinceConnect = (now - new Date(config.connected_at + ' UTC').getTime()) / (1000 * 60 * 60 * 24)
    const swapped = canSwap && daysSinceConnect > 7 ? await longLivedToken(config.access_token) : null
    if (swapped) await store(swapped)
    else await db.execute({sql: "UPDATE instagram_config SET last_validated_at = datetime('now') WHERE id = 1", args: []})
  } catch {
    // Network error during validation — assume still connected, retry next time
  }

  return connected()
}

export async function DELETE() {
  const db = await getDb()
  await db.execute({sql: 'DELETE FROM instagram_config WHERE id = 1', args: []})
  return NextResponse.json({ ok: true })
}
