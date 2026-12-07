import { NextRequest, NextResponse } from 'next/server'
import { readFileSync } from 'node:fs'
import { getDb } from '@/lib/db'
import { gmailSentProvider, syncSentMail, type SentProvider } from '@/lib/crmGmail'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST { force? }. Kyle is signed in. Checks the hello@ Sent folder for emails to CRM contacts and logs them (see crmGmail.ts).
// Without force, a check is skipped when one ran in the last 10 minutes. CRM_GMAIL_FAKE_FILE is for local tests only:
// when set it reads sent messages from that JSON file instead of Gmail, and it is never set in production.
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { force?: boolean }
  const fake = process.env.CRM_GMAIL_FAKE_FILE
  const provider: SentProvider = fake
    ? async (_since, skip) => (JSON.parse(readFileSync(fake, 'utf8')) as { id: string; to: string[]; subject: string; ms: number }[]).filter(m => !skip.has(m.id))
    : gmailSentProvider
  return NextResponse.json(await syncSentMail(await getDb(), provider, { force: b.force === true }))
}
