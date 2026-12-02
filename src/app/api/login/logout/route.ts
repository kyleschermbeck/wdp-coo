import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE } from '@/lib/session'

export const dynamic = 'force-dynamic'

// Signs out on this device by clearing the cookie. POST only, so a stray link or image cannot sign you out.
export async function POST(req: NextRequest) {
  const res = NextResponse.redirect(new URL('/login', req.nextUrl.origin), 303)
  res.cookies.delete({ name: SESSION_COOKIE, path: '/' })
  return res
}
