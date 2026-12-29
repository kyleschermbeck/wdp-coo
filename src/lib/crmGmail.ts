import type { Client } from '@libsql/client'
import { ensureCrm, reviewKey, runAction } from './crm'
import { etDay } from './dateRange'
import { toPlain } from './emailLinks'
import { getGmailClient } from './gmail'

// Gmail sent-mail matching for the CRM (Kyle, 2026-12-07). When Kyle sends an email from hello@ to someone who is a CRM
// account's contact address, the CRM logs it the way his "Sent first message" tap would: the account moves to Contacted and
// the follow-up dates start from the day it was sent. It only READS the Sent folder headers (To, Cc, Subject, date), never
// the message body, and never sends, labels or deletes anything. Matching is by exact email address.
//   - Looks at prospects, accounts already Contacted and Not now accounts. Other stages are left alone.
//   - At most one send per account per check. An account already Contacted counts a new email as a follow-up only when it
//     was sent on a later day than the first contact, so tapping the button yourself never double counts.
//   - Every message looked at is remembered (crm_gmail_seen), so nothing is logged twice.
//   - A draft made with "Push to Gmail" is recognised by its thread when it goes out: its exact text is logged, the
//     suggestion is cleared and the next pre-written follow-up moves up, as "I sent it" would (2026-12-29).

export interface SentMessage { id: string; to: string[]; subject: string; ms: number; thread?: string }
export type SentProvider = (sinceSec: number, skip: Set<string>) => Promise<SentMessage[]>
export interface Logged { account_id: number; name: string; subject: string; on: string }
export interface SyncResult { status: 'ok' | 'not_connected' | 'throttled' | 'error'; checked: number; logged: Logged[]; at: string; message?: string }

const FIRST_LOOKBACK_SEC = 3 * 24 * 3600
const THROTTLE_MS = 10 * 60 * 1000
const MAX_MESSAGES = 150
const WATCHED = new Set(['prospect', 'contacted', 'not_now'])

async function ensureTables(db: Client) {
  await db.execute(`CREATE TABLE IF NOT EXISTS crm_gmail_seen (message_id TEXT PRIMARY KEY, account_id INTEGER, outcome TEXT NOT NULL, seen_at TEXT NOT NULL DEFAULT (datetime('now')))`)
  await db.execute(`CREATE TABLE IF NOT EXISTS crm_gmail_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
}
const getState = async (db: Client, key: string) => { const r = (await db.execute({ sql: `SELECT value FROM crm_gmail_state WHERE key = ?`, args: [key] })).rows[0]; return r ? String(r.value) : null }
const setState = (db: Client, key: string, value: string) => db.execute({ sql: `INSERT INTO crm_gmail_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, args: [key, value] })

export const emailsIn = (text: string): string[] => [...new Set((text.match(/[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? []).map(e => e.toLowerCase()))]

/** The Gmail Sent folder since a time, headers only. Throws 'not_connected' when Gmail is not linked. */
export const gmailSentProvider: SentProvider = async (sinceSec, skip) => {
  const gmail = await getGmailClient()
  if (!gmail) throw new Error('not_connected')
  const ids: string[] = []
  let pageToken: string | undefined
  for (let page = 0; page < 3 && ids.length < MAX_MESSAGES; page++) {
    const r = await gmail.users.messages.list({ userId: 'me', q: `in:sent after:${sinceSec}`, maxResults: 100, ...(pageToken ? { pageToken } : {}) })
    for (const m of r.data.messages ?? []) if (m.id && !skip.has(m.id)) ids.push(m.id)
    pageToken = r.data.nextPageToken ?? undefined
    if (!pageToken) break
  }
  const out: SentMessage[] = []
  for (let i = 0; i < Math.min(ids.length, MAX_MESSAGES); i += 10) {
    const batch = await Promise.all(ids.slice(i, i + 10).map(id => gmail.users.messages.get({ userId: 'me', id, format: 'metadata', metadataHeaders: ['To', 'Cc', 'Subject'] })))
    for (const g of batch) {
      const h = (n: string) => g.data.payload?.headers?.find(x => x.name?.toLowerCase() === n.toLowerCase())?.value ?? ''
      out.push({ id: String(g.data.id), to: emailsIn(`${h('To')} ${h('Cc')}`), subject: h('Subject') || '(no subject)', ms: Number(g.data.internalDate) || Date.now(), thread: g.data.threadId ?? undefined })
    }
  }
  return out
}

export async function syncSentMail(db: Client, provider: SentProvider, opts: { force?: boolean } = {}): Promise<SyncResult> {
  await ensureCrm(db)
  await ensureTables(db)
  const startMs = Date.now()
  const at = new Date(startMs).toISOString()
  const last = Number(await getState(db, 'last_run_ms')) || 0
  if (!opts.force && startMs - last < THROTTLE_MS) return { status: 'throttled', checked: 0, logged: [], at }

  const sinceSec = Number(await getState(db, 'since_sec')) || Math.floor(startMs / 1000) - FIRST_LOOKBACK_SEC
  const seenRows = (await db.execute(`SELECT message_id FROM crm_gmail_seen WHERE seen_at > datetime('now', '-30 days')`)).rows
  let msgs: SentMessage[]
  try { msgs = await provider(sinceSec, new Set(seenRows.map(r => String(r.message_id)))) }
  catch (e) {
    const m = String((e as Error)?.message ?? e)
    return { status: m === 'not_connected' ? 'not_connected' : 'error', checked: 0, logged: [], at, message: m === 'not_connected' ? 'Gmail is not connected.' : 'Could not read Gmail just now.' }
  }

  const accounts = (await db.execute(`SELECT id, name, stage, email, contacted_on, draft_subject, draft_text, gm_thread, gm_key FROM crm_accounts`)).rows
  const byEmail = new Map<string, Set<number>>()
  const add = (email: unknown, id: number) => { for (const e of emailsIn(String(email ?? ''))) { if (!byEmail.has(e)) byEmail.set(e, new Set()); byEmail.get(e)!.add(id) } }
  for (const a of accounts) add(a.email, Number(a.id))
  for (const p of (await db.execute(`SELECT account_id, email FROM crm_people WHERE email IS NOT NULL`)).rows) add(p.email, Number(p.account_id))
  const acct = new Map(accounts.map(a => [Number(a.id), a]))

  const logged: Logged[] = []
  const done = new Set<number>()
  for (const m of msgs.sort((x, y) => x.ms - y.ms)) {
    const hits = new Set<number>()
    for (const e of m.to) for (const id of byEmail.get(e) ?? []) hits.add(id)
    let outcome = hits.size ? 'skipped' : 'no_match'
    let firstId: number | null = null
    // The draft pushed from the CRM, now sent: matched by its thread, so an edited subject or recipient still counts.
    const pushed = m.thread ? accounts.find(a => String(a.gm_thread ?? '') === m.thread) : undefined
    if (pushed && String(pushed.stage) !== 'declined' && pushed.draft_text && String(pushed.gm_key) === reviewKey(pushed.draft_subject as string | null, String(pushed.draft_text))) {
      const id = Number(pushed.id), day = etDay(m.ms)
      await runAction(db, id, { action: 'sent', draft: true, on: day, how: 'email', note: `Subject: ${m.subject.slice(0, 200)}\n\n${toPlain(String(pushed.draft_text))}` }, 'system')
      await db.execute({ sql: `UPDATE crm_accounts SET gm_thread = NULL, gm_key = NULL, gm_on = NULL WHERE id = ?`, args: [id] })
      pushed.gm_thread = null
      done.add(id)
      logged.push({ account_id: id, name: String(pushed.name), subject: m.subject, on: day })
      firstId = id
      outcome = 'logged'
    }
    for (const id of hits) {
      firstId ??= id
      const a = acct.get(id)!
      const day = etDay(m.ms)
      const stage = String(a.stage)
      if (!WATCHED.has(stage) || done.has(id)) continue
      if (stage === 'contacted' && !(a.contacted_on && day > String(a.contacted_on))) continue
      await runAction(db, id, { action: 'sent', on: day, how: 'email', note: `Email sent: "${m.subject.slice(0, 200)}" (found in Gmail Sent).` }, 'system')
      done.add(id)
      logged.push({ account_id: id, name: String(a.name), subject: m.subject, on: day })
      outcome = 'logged'
    }
    await db.execute({ sql: `INSERT OR IGNORE INTO crm_gmail_seen (message_id, account_id, outcome) VALUES (?, ?, ?)`, args: [m.id, firstId, outcome] })
  }
  await setState(db, 'since_sec', String(Math.floor(startMs / 1000) - 300))
  await setState(db, 'last_run_ms', String(startMs))
  return { status: 'ok', checked: msgs.length, logged, at }
}
