import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, STATE_COOKIE, allowedEmail, authSecret, createSession, nextNightExpiry } from '@/lib/session'

export const dynamic = 'force-dynamic'

function fail(req: NextRequest, code: string) {
  const res = NextResponse.redirect(new URL(`/login?error=${code}`, req.nextUrl.origin))
  res.cookies.delete({ name: STATE_COOKIE, path: '/api/login/' })
  return res
}

// Step 2: Google sends the browser back with a one-time code. We swap it for the user's email directly with
// Google over HTTPS, check it is the one allowed account, then set a signed cookie. Nothing is stored in a database
// and no token is kept.
export async function GET(req: NextRequest) {
  // Separate from the Gmail client (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET), so the sign-in can use its own
  // Google client that has no Gmail access.
  const clientId = process.env.LOGIN_GOOGLE_CLIENT_ID
  const clientSecret = process.env.LOGIN_GOOGLE_CLIENT_SECRET
  const allowed = allowedEmail()
  if (!clientId || !clientSecret || !allowed || !authSecret()) return fail(req, 'not_configured')

  const code = req.nextUrl.searchParams.get('code')
  const state = req.nextUrl.searchParams.get('state')
  const savedState = req.cookies.get(STATE_COOKIE)?.value
  if (req.nextUrl.searchParams.get('error')) return fail(req, 'denied')
  if (!code || !state || !savedState || state !== savedState) return fail(req, 'bad_state')

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${req.nextUrl.origin}/api/login/google/callback`,
        grant_type: 'authorization_code',
      }),
    })
    if (!tokenRes.ok) return fail(req, 'auth_failed')
    const { id_token } = (await tokenRes.json()) as { id_token?: string }
    if (!id_token) return fail(req, 'auth_failed')

    // The id token came straight from Google over HTTPS in exchange for our one-time code, so it is trusted.
    // Still check who it is for, who issued it, and that it is current.
    const claims = JSON.parse(Buffer.from(id_token.split('.')[1], 'base64url').toString('utf8')) as {
      iss?: string; aud?: string; exp?: number; email?: string; email_verified?: boolean
    }
    const issuerOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com'
    if (!issuerOk || claims.aud !== clientId || !claims.exp || claims.exp < Date.now() / 1000) return fail(req, 'auth_failed')
    if (!claims.email || claims.email_verified !== true) return fail(req, 'auth_failed')
    if (claims.email.toLowerCase() !== allowed) return fail(req, 'not_allowed')

    const res = NextResponse.redirect(new URL('/', req.nextUrl.origin))
    const expiresAt = nextNightExpiry() // 3:00 AM Eastern, signs everyone out nightly
    res.cookies.set(SESSION_COOKIE, await createSession(claims.email, expiresAt), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: Math.max(60, expiresAt - Math.floor(Date.now() / 1000)),
    })
    res.cookies.delete({ name: STATE_COOKIE, path: '/api/login/' })
    return res
  } catch {
    return fail(req, 'auth_failed')
  }
}
