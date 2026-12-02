import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, authSecret, allowedEmail, verifySession } from '@/lib/session'

// Every page and API route needs a valid sign-in, except the few below.
// - /login and /api/login/*: the sign-in itself.
// - /api/cron/*: Vercel Cron cannot sign in. The route itself requires the CRON_SECRET bearer token.
// - /api/csuite/publish: Rosemary's publish script cannot sign in. The route itself requires CSUITE_PUBLISH_SECRET.
// Static files (fonts, icons, the manifest) are left out by the matcher.
const PUBLIC_PREFIXES = ['/login', '/api/login/']
const CRON_PREFIX = '/api/cron/'
const PUBLISH_PATH = '/api/csuite/publish'

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (PUBLIC_PREFIXES.some(p => pathname === p.replace(/\/$/, '') || pathname.startsWith(p))) return NextResponse.next()
  if (pathname.startsWith(CRON_PREFIX)) return NextResponse.next()
  if (pathname === PUBLISH_PATH) return NextResponse.next()

  const configured = !!authSecret() && !!allowedEmail()

  // Local development without the login settings: allow, so the app on this computer keeps working.
  if (!configured && process.env.NODE_ENV !== 'production') return NextResponse.next()

  // In production the login fails closed. Missing settings means nobody gets in.
  const email = configured ? await verifySession(req.cookies.get(SESSION_COOKIE)?.value) : null
  if (email) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }
  const url = req.nextUrl.clone()
  url.pathname = '/login'
  url.search = ''
  if (!configured) url.searchParams.set('error', 'not_configured')
  return NextResponse.redirect(url)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest).*)'],
}
