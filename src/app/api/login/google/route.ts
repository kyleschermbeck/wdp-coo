import { NextRequest, NextResponse } from 'next/server'
import { STATE_COOKIE, randomState } from '@/lib/session'

export const dynamic = 'force-dynamic'

// Step 1 of the sign-in: send the browser to Google. Only the sign-in scopes are requested
// (openid and email), so this grants no access to Gmail or anything else.
export async function GET(req: NextRequest) {
  const clientId = process.env.LOGIN_GOOGLE_CLIENT_ID
  if (!clientId) return NextResponse.redirect(new URL('/login?error=not_configured', req.nextUrl.origin))

  const state = randomState()
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${req.nextUrl.origin}/api/login/google/callback`,
    response_type: 'code',
    scope: 'openid email',
    state,
    prompt: 'select_account',
  })
  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/login/',
    maxAge: 10 * 60,
  })
  return res
}
