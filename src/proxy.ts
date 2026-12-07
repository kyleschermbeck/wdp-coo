import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, authSecret, allowedEmail, verifySession } from '@/lib/session'

// Every page and API route needs a valid sign-in, except the few below.
// - /login and /api/login/*: the sign-in itself.
// - /api/cron/*: Vercel Cron cannot sign in. The route itself requires the CRON_SECRET bearer token.
// - /api/csuite/publish: Rosemary's publish script cannot sign in. The route itself requires CSUITE_PUBLISH_SECRET.
// - /api/csuite/gmail-drafts: same secret. It can only create Gmail drafts, never send (ticket A31).
// - /api/csuite/crm: same secret. Agents add prospects, research and notes; no deletes, no sending (ticket A34).
// - /api/csuite/tasks: same secret. Rosemary's publish script collects the tasks and sub-task ticks Kyle entered in the app. Read, plus marking them filed.
// - /api/csuite/recipes: same secret. Agents list Recipe Lab drafts and fill in missing Keywords, Tips, Considerations, caption and hashtags on drafts only.
// Static files (fonts, icons, the manifest) are left out by the matcher.
const PUBLIC_PREFIXES = ['/login', '/api/login/']
const CRON_PREFIX = '/api/cron/'
const PUBLISH_PATH = '/api/csuite/publish'
const DRAFTS_PATH = '/api/csuite/gmail-drafts'
const CRM_AGENT_PATH = '/api/csuite/crm'
const RECIPES_AGENT_PATH = '/api/csuite/recipes'
const TASKS_AGENT_PATH = '/api/csuite/tasks'

// Tasks, projects and everything under them are read only. Changes go through Rosemary in the Claude chat.
// This blocks every write (POST, PUT, PATCH, DELETE) on those routes, whoever sends it. Reads still work.
const READ_ONLY_PREFIXES = ['/api/tasks', '/api/projects', '/api/subtasks', '/api/subtask-items', '/api/task-attachments']
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (PUBLIC_PREFIXES.some(p => pathname === p.replace(/\/$/, '') || pathname.startsWith(p))) return NextResponse.next()
  if (pathname.startsWith(CRON_PREFIX)) return NextResponse.next()
  if (pathname === PUBLISH_PATH || pathname === DRAFTS_PATH || pathname === CRM_AGENT_PATH || pathname === RECIPES_AGENT_PATH || pathname === TASKS_AGENT_PATH) return NextResponse.next()

  if (WRITE_METHODS.has(req.method) && READ_ONLY_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'))) {
    return NextResponse.json({ error: 'read_only', message: 'Read only. Ask Rosemary to change this.' }, { status: 403 })
  }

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
