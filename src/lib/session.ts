// Signed session cookie for the single-user Google sign-in.
// Uses Web Crypto only (no extra packages) so it works in the proxy and in route handlers.
// The cookie holds { email, exp } and an HMAC-SHA256 signature made with AUTH_SECRET.

export const SESSION_COOKIE = 'wdp_session'
export const STATE_COOKIE = 'wdp_oauth_state'
export const SESSION_DAYS = 30

const enc = new TextEncoder()

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const b of arr) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return Uint8Array.from(bin, c => c.charCodeAt(0))
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

/** The secret must exist and be long enough. Never falls back to a default. */
export function authSecret(): string | null {
  const s = process.env.AUTH_SECRET
  return s && s.length >= 32 ? s : null
}

export function allowedEmail(): string | null {
  const e = process.env.ALLOWED_EMAIL?.trim().toLowerCase()
  return e || null
}

/**
 * Everyone is signed out every night at 3:00 AM Eastern (the time follows daylight saving).
 * Returns that moment as unix seconds. A sign-in less than two hours before it lasts until the following night,
 * so signing in late at night does not cut you off almost immediately.
 */
export function nextNightExpiry(nowMs: number = Date.now()): number {
  const hourEastern = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' })
  const start = new Date(nowMs)
  for (let day = 0; day < 4; day++) {
    // 3:00 AM Eastern is 07:00 UTC in summer time and 08:00 UTC in winter time. Pick the one that reads as 3 in New York.
    for (const utcHour of [7, 8]) {
      const t = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + day, utcHour)
      if (Number(hourEastern.format(t)) === 3 && t - nowMs > 2 * 60 * 60 * 1000) return Math.floor(t / 1000)
    }
  }
  return Math.floor(nowMs / 1000) + 24 * 60 * 60 // fallback, not expected
}

export async function createSession(email: string, expUnixSeconds: number = nextNightExpiry() ): Promise<string> {
  const secret = authSecret()
  if (!secret) throw new Error('AUTH_SECRET is missing or too short')
  const exp = expUnixSeconds
  const payload = b64url(enc.encode(JSON.stringify({ email: email.toLowerCase(), exp })))
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload))
  return `${payload}.${b64url(sig)}`
}

/** Returns the signed-in email, or null if the cookie is missing, forged, expired, or not the allowed account. */
export async function verifySession(token: string | undefined): Promise<string | null> {
  const secret = authSecret()
  const allowed = allowedEmail()
  if (!token || !secret || !allowed) return null
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig) as BufferSource, enc.encode(payload))
    if (!ok) return null
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { email?: string; exp?: number }
    const now = Math.floor(Date.now() / 1000)
    if (!data.email || !data.exp || data.exp < now) return null
    // Sessions now end the next night at 3 AM Eastern, so none can legitimately run past about 27 hours.
    // This also retires the 30 day cookies issued before nightly sign-out existed.
    if (data.exp - now > 27 * 60 * 60) return null
    return data.email === allowed ? data.email : null
  } catch {
    return null
  }
}

export function randomState(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(24)))
}
