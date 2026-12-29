import type { Client, InValue } from '@libsql/client'
import { addDays, etDay, isDay } from './dateRange'
import { laneState, scheduleFromLanes, type LaneKey } from './crmLanes'

// CRM (ticket A34, slice 1: outreach). One record per account: a business or a person, with its
// contact people, a conversation log, a stage and the next follow-up date.
// Scope decided with Kyle 2026-12-04/05 (wdp-c-suite ops/plans/crm-scope.md):
// - Agents add prospects and notes directly. They never send anything, never delete, and change a
//   stage only on Kyle's word (the agent route requires his words and logs them).
// - Kyle can decline a prospect ("already reached out" or "not a fit") and add his own prospects,
//   which are marked "needs research" until Sal fills them in.
// - Follow-up dates come from the approved rules (revenue plan Q7) whenever the stage changes.

export const TYPES = ['direct_customer', 'faire_retailer', 'direct_wholesale', 'gifting_buyer', 'fundraising_group', 'partner'] as const
export type AccountType = typeof TYPES[number]
export const TYPE_LABEL: Record<AccountType, string> = {
  direct_customer: 'Direct customer', faire_retailer: 'Faire retailer', direct_wholesale: 'Direct wholesale',
  gifting_buyer: 'Gifting buyer', fundraising_group: 'Fundraising group', partner: 'Partner',
}

export const STAGES = ['prospect', 'contacted', 'replied', 'sample_visit', 'first_order', 'repeat', 'not_now', 'lost', 'declined'] as const
export type Stage = typeof STAGES[number]
export const STAGE_LABEL: Record<Stage, string> = {
  prospect: 'Prospect', contacted: 'Contacted', replied: 'Replied', sample_visit: 'Sample or visit',
  first_order: 'First order', repeat: 'Repeat', not_now: 'Not now', lost: 'Lost', declined: 'Declined',
}

export const LOG_KINDS = ['note', 'email', 'faire_message', 'visit', 'call', 'instagram', 'text', 'order', 'research', 'stage', 'follow_up'] as const
export type LogKind = typeof LOG_KINDS[number]
export const LOG_LABEL: Record<LogKind, string> = {
  note: 'Note', email: 'Email', faire_message: 'Faire message', visit: 'Visit', call: 'Call', instagram: 'Instagram DM',
  text: 'Text', order: 'Order', research: 'Research', stage: 'Stage', follow_up: 'Follow-up',
}

export interface Account {
  id: number
  ref: string | null
  name: string
  kind: 'business' | 'person'
  type: AccountType | null
  stage: Stage
  needs_research: number
  city: string | null
  region: string | null
  website: string | null
  instagram: string | null
  email: string | null
  phone: string | null
  why_prospect: string | null
  why_convert: string | null
  first_step: string | null
  sources: string | null
  decline_reason: string | null
  decline_note: string | null
  next_follow_up: string | null
  follow_up_note: string | null
  follow_up_step: number
  contacted_on: string | null
  last_activity_on: string | null
  added_by: string
  created_at: string
  updated_at: string
  // Suggested message (Kyle, 2026-12-05): one draft at a time, written by an agent or edited by Kyle.
  // Agents never send it; Kyle copies it, sends it himself and taps Sent, which logs the text and clears it.
  draft_text: string | null
  // What Kyle marked reviewed (2026-12-29): the wording itself, so any rewrite reads as not reviewed again.
  draft_ok: string | null
  ig_ok: string | null
  // "Push to Gmail": the Gmail thread of the draft, and the wording it holds.
  gm_thread: string | null
  gm_key: string | null
  gm_on: string | null
  draft_subject: string | null
  draft_channel: string | null
  draft_why: string | null
  draft_by: string | null
  draft_on: string | null
  // Second suggested message (Kyle, 2026-12-08): the Instagram DM that goes with the email. Same rules as the first.
  ig_text: string | null
  ig_why: string | null
  ig_by: string | null
  ig_on: string | null
  // Pre-written follow-ups (Kyle, 2026-12-10): day 5 and day 12 for the email and the Instagram message. Sent first touch promotes the next one into the message slot.
  fu_email_1: string | null
  fu_email_2: string | null
  fu_ig_1: string | null
  fu_ig_2: string | null
  fu_by: string | null
  fu_on: string | null
}
export type AccountRow = Account & { orders_count: number | null; total_spent: number | null; last_order_on: string | null; faire_customer: number }

const CONTACT_KEYS = ['website', 'instagram', 'email', 'phone'] as const
/** A business with no website, Instagram, email or phone on file. Kyle (2026-12-05) wants these tagged so he can add what he has by hand. */
export function needsContact(a: Pick<Account, 'kind' | 'website' | 'instagram' | 'email' | 'phone'>) {
  return a.kind === 'business' && !CONTACT_KEYS.some(k => String(a[k] ?? '').trim())
}
export interface Person { id: number; account_id: number; name: string; role: string | null; email: string | null; phone: string | null; instagram: string | null; source: string | null }
export interface LogEntry { id: number; account_id: number; kind: LogKind; summary: string; occurred_on: string; by: string; created_at: string; edited_at?: string | null; channel?: string | null }

let ready: Promise<void> | null = null

/** Creates the CRM tables the first time they are needed (the app creates tables lazily). */
export function ensureCrm(db: Client): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await db.execute(`CREATE TABLE IF NOT EXISTS crm_accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ref TEXT UNIQUE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'business',
        type TEXT,
        stage TEXT NOT NULL DEFAULT 'prospect',
        needs_research INTEGER NOT NULL DEFAULT 0,
        city TEXT, region TEXT, website TEXT, instagram TEXT, email TEXT, phone TEXT,
        why_prospect TEXT, why_convert TEXT, first_step TEXT, sources TEXT,
        decline_reason TEXT, decline_note TEXT,
        next_follow_up TEXT, follow_up_note TEXT, follow_up_step INTEGER NOT NULL DEFAULT 0,
        contacted_on TEXT, last_activity_on TEXT,
        added_by TEXT NOT NULL DEFAULT 'kyle',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`)
      await db.execute(`CREATE TABLE IF NOT EXISTS crm_people (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
        name TEXT NOT NULL, role TEXT, email TEXT, phone TEXT, instagram TEXT, source TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`)
      await db.execute(`CREATE TABLE IF NOT EXISTS crm_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        summary TEXT NOT NULL,
        occurred_on TEXT NOT NULL,
        by TEXT NOT NULL DEFAULT 'kyle',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`)
      // Orders linked to accounts (slice 2, Contacts merge). Filled by syncOrdersToCrm in crmOrders.ts.
      await db.execute(`CREATE TABLE IF NOT EXISTS crm_order_links (
        shopify_id TEXT PRIMARY KEY,
        account_id INTEGER NOT NULL REFERENCES crm_accounts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`)
      await db.execute(`CREATE INDEX IF NOT EXISTS crm_order_links_account ON crm_order_links (account_id)`)
      // Why Kyle declined or deleted a prospect an agent suggested (2026-12-09). Survives deletes so agents can learn from it.
      await db.execute(`CREATE TABLE IF NOT EXISTS crm_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        action TEXT NOT NULL,
        account_name TEXT NOT NULL, account_ref TEXT, type TEXT, city TEXT, region TEXT, website TEXT, why_prospect TEXT, added_by TEXT,
        reason TEXT NOT NULL,
        by TEXT NOT NULL DEFAULT 'kyle',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`)
      await db.execute(`CREATE INDEX IF NOT EXISTS crm_accounts_due ON crm_accounts (next_follow_up)`)
      await db.execute(`CREATE INDEX IF NOT EXISTS crm_log_account ON crm_log (account_id, occurred_on)`)
      try { await db.execute(`ALTER TABLE crm_log ADD COLUMN edited_at TEXT`) } catch { /* already exists */ }
      // Which channel a sent message went out on (2026-12-29), so follow-ups count per channel.
      try { await db.execute(`ALTER TABLE crm_log ADD COLUMN channel TEXT`) } catch { /* already exists */ }
      // Suggested message columns (added 2026-12-05; safe no-op once present).
      for (const col of ['draft_text TEXT', 'draft_subject TEXT', 'draft_channel TEXT', 'draft_why TEXT', 'draft_by TEXT', 'draft_on TEXT', 'ig_text TEXT', 'ig_why TEXT', 'ig_by TEXT', 'ig_on TEXT', 'fu_email_1 TEXT', 'fu_email_2 TEXT', 'fu_ig_1 TEXT', 'fu_ig_2 TEXT', 'fu_by TEXT', 'fu_on TEXT', 'draft_ok TEXT', 'ig_ok TEXT', 'gm_thread TEXT', 'gm_key TEXT', 'gm_on TEXT']) {
        try { await db.execute(`ALTER TABLE crm_accounts ADD COLUMN ${col}`) } catch { /* already exists */ }
      }
    })().catch(e => { ready = null; throw e })
  }
  return ready
}

export const today = () => etDay(Date.now())

export const AGENT_NAME: Record<string, string> = { 'chief-of-staff': 'Rosemary', cso: 'Sal', cmo: 'Marti', coo: 'Ollie', cfo: 'Finny', cto: 'Tess', 'customer-officer': 'Cassie', 'creative-director': 'Cleo' }

// ─── Follow-up rules (revenue plan Q7, approved 2026-12-04) ──────────────────
// Contacted: follow up 5 days after the first message is sent, then 7 days after that follow-up is sent; with no reply
// after that, move to Not now and try again in 90 days. After a visit: one follow-up email 2 days later with the gift sheet.

export interface FollowUp { next_follow_up: string | null; follow_up_note: string | null; follow_up_step: number }

/** The follow-up an account gets when it enters a stage. `on` is the day the change happened. */
export function followUpForStage(stage: Stage, on: string, kind: Account['kind']): FollowUp {
  switch (stage) {
    case 'contacted': return { next_follow_up: addDays(on, 5), follow_up_note: 'First follow-up (day 5)', follow_up_step: 1 }
    case 'replied': return { next_follow_up: addDays(on, 2), follow_up_note: 'Reply and agree a next step', follow_up_step: 0 }
    case 'sample_visit': return { next_follow_up: addDays(on, 2), follow_up_note: 'Follow-up email with the gift sheet (day 2)', follow_up_step: 0 }
    case 'first_order':
    case 'repeat': return kind === 'business'
      ? { next_follow_up: addDays(on, 30), follow_up_note: 'Reorder note (30 days after the order)', follow_up_step: 0 }
      : { next_follow_up: null, follow_up_note: null, follow_up_step: 0 }
    case 'not_now': return { next_follow_up: addDays(on, 90), follow_up_note: 'Try again (90 days after Not now)', follow_up_step: 0 }
    default: return { next_follow_up: null, follow_up_note: null, follow_up_step: 0 }
  }
}

/**
 * The next follow-up after Kyle marks a follow-up as sent while the account is still Contacted. Counted from the day
 * he sent it, never from the first touch, so running late cannot put the next one tomorrow or in the past (Kyle, 2026-12-26).
 */
export function followUpAfterSent(a: Pick<Account, 'follow_up_step'>, on: string): FollowUp {
  if (a.follow_up_step <= 1) return { next_follow_up: addDays(on, 7), follow_up_note: 'Second follow-up', follow_up_step: 2 }
  return { next_follow_up: addDays(on, 7), follow_up_note: 'No reply after two follow-ups: move to Not now?', follow_up_step: 3 }
}

// A Faire shop that has not answered a check-in hears from Kyle again 30 days later (Kyle, 2026-12-26).
const FAIRE_RETRY_DAYS = 30
// Where a shop leaves a review: the request link from the Reviews page in Kyle's Faire brand account.
const FAIRE_REVIEW_LINK = 'https://www.faire.com/my-reviews/brand/b_4aq84bubqs'

/** The second check-in, saved as the shop's suggested message. Nothing is sent from here. */
function faireSecondCheckIn(city: string | null): string {
  return [
    `Hi there, it's Kyle from Weeknight Dinner Party${city === 'Raleigh' ? ', a fellow Raleigh neighbor' : ''}. I know things get busy, so I wanted to check back in. How are the blends doing on your shelf? If you're running low or want to try a new one, I'm happy to help.`,
    FAIRE_REVIEW_LINK && `If you have a minute, a quick review on Faire helps a growing brand like mine a lot: ${FAIRE_REVIEW_LINK}`,
    `Restocking is easy through my Faire page: https://www.faire.com/direct/weeknightdinnerparty\nAnd the recipes behind the blends are on my site: https://www.weeknightdinnerparty.com`,
    'Welcome to the party,\nKyle',
  ].filter(Boolean).join('\n\n')
}

// ─── Reading ─────────────────────────────────────────────────────────────────

export const VIEWS = ['working', 'prospects', 'research', 'customers', 'faire', 'not_now', 'declined', 'all'] as const
export type View = typeof VIEWS[number]

// A Faire customer has placed at least one order through Faire (stage first_order or repeat) and is either a Faire retailer
// or has a Faire order in its log. Type alone is not enough: a prospect with a Faire shop has not ordered yet (Kyle, 2026-12-09).
const FAIRE_CUSTOMER = `stage IN ('first_order','repeat') AND (type = 'faire_retailer' OR id IN (SELECT account_id FROM crm_log WHERE kind = 'order' AND summary LIKE '%· Faire%'))`

const VIEW_SQL: Record<View, string> = {
  // Working is the outreach list: individual site buyers live under Customers, not here.
  working: `stage NOT IN ('declined','lost','not_now') AND NOT (kind = 'person' AND stage IN ('first_order','repeat') AND next_follow_up IS NULL)`,
  prospects: `stage = 'prospect'`,
  research: `needs_research = 1 AND stage NOT IN ('declined','lost')`,
  customers: `stage IN ('first_order','repeat')`,
  faire: FAIRE_CUSTOMER,
  not_now: `stage IN ('not_now','lost')`,
  declined: `stage = 'declined'`,
  all: `1 = 1`,
}

const rowsOf = <T,>(r: { rows: unknown[] }) => r.rows.map(x => ({ ...(x as object) })) as T[]

export async function listAccounts(db: Client, opts: { view?: string; type?: string; q?: string; limit?: number } = {}) {
  await ensureCrm(db)
  const view = (VIEWS as readonly string[]).includes(opts.view ?? '') ? opts.view as View : 'working'
  const where = [VIEW_SQL[view]]
  const args: InValue[] = []
  if (opts.type && (TYPES as readonly string[]).includes(opts.type)) { where.push('type = ?'); args.push(opts.type) }
  if (opts.q?.trim()) {
    where.push(`(name LIKE ? OR city LIKE ? OR email LIKE ? OR instagram LIKE ? OR id IN (SELECT account_id FROM crm_people WHERE name LIKE ? OR email LIKE ?))`)
    const like = `%${opts.q.trim()}%`
    args.push(like, like, like, like, like, like)
  }
  const limit = Math.min(Math.max(opts.limit ?? 500, 1), 1000)
  const order = view === 'customers'
    ? `last_order_on DESC, name COLLATE NOCASE`
    : `CASE WHEN next_follow_up IS NULL THEN 1 ELSE 0 END, next_follow_up, needs_research DESC, name COLLATE NOCASE`
  const rows = rowsOf<AccountRow>(await db.execute({
    sql: `SELECT a.*, s.orders_count, s.total_spent, s.last_order_at, substr(s.last_order_at, 1, 10) AS last_order_on, CASE WHEN ${FAIRE_CUSTOMER} THEN 1 ELSE 0 END AS faire_customer FROM crm_accounts a
          LEFT JOIN (SELECT l.account_id, COUNT(*) AS orders_count, ROUND(SUM(COALESCE(o.current_total_price, o.total_price)), 2) AS total_spent, MAX(o.created_at) AS last_order_at
                     FROM crm_order_links l JOIN shopify_orders o ON o.shopify_id = l.shopify_id
                     WHERE lower(COALESCE(o.financial_status, '')) NOT IN ('voided', 'refunded') GROUP BY l.account_id) s ON s.account_id = a.id
          WHERE ${where.join(' AND ')}
          ORDER BY ${order} LIMIT ${limit}`,
    args,
  }))
  const counts = rowsOf<{ stage: Stage; n: number; research: number }>(await db.execute(
    `SELECT stage, COUNT(*) AS n, SUM(needs_research) AS research FROM crm_accounts GROUP BY stage`))
  const byStage = Object.fromEntries(STAGES.map(s => [s, 0])) as Record<Stage, number>
  let research = 0
  for (const c of counts) { byStage[c.stage] = Number(c.n); if (c.stage !== 'declined' && c.stage !== 'lost') research += Number(c.research ?? 0) }
  const money = rowsOf<{ customers: number; repeat: number; spent: number | null }>(await db.execute(`
    SELECT COUNT(*) AS customers, SUM(CASE WHEN stage = 'repeat' THEN 1 ELSE 0 END) AS repeat,
           (SELECT ROUND(SUM(COALESCE(o.current_total_price, o.total_price)), 2) FROM crm_order_links l JOIN shopify_orders o ON o.shopify_id = l.shopify_id
            WHERE lower(COALESCE(o.financial_status, '')) NOT IN ('voided', 'refunded')) AS spent
    FROM crm_accounts WHERE stage IN ('first_order', 'repeat')`))[0]
  const faire = Number(rowsOf<{ n: number }>(await db.execute(`SELECT COUNT(*) AS n FROM crm_accounts WHERE ${FAIRE_CUSTOMER}`))[0]?.n ?? 0)
  return { view, accounts: rows, counts: { byStage, research, faire }, customers: { count: Number(money?.customers ?? 0), repeat: Number(money?.repeat ?? 0), spent: Number(money?.spent ?? 0) } }
}

export async function getAccount(db: Client, id: number) {
  await ensureCrm(db)
  const a = rowsOf<Account & { faire_customer: number }>(await db.execute({ sql: `SELECT *, CASE WHEN ${FAIRE_CUSTOMER} THEN 1 ELSE 0 END AS faire_customer FROM crm_accounts WHERE id = ?`, args: [id] }))[0]
  if (!a) return null
  const people = rowsOf<Person>(await db.execute({ sql: `SELECT * FROM crm_people WHERE account_id = ? ORDER BY id`, args: [id] }))
  const log = rowsOf<LogEntry>(await db.execute({ sql: `SELECT * FROM crm_log WHERE account_id = ? ORDER BY occurred_on DESC, id DESC`, args: [id] }))
  return { account: a, people, log }
}

/** Follow-ups due today or earlier, oldest first, with each account's last log line. */
export async function dueFollowUps(db: Client, on = today()) {
  await ensureCrm(db)
  const rows = rowsOf<Account & { last_summary: string | null; last_kind: string | null; faire_customer: number }>(await db.execute({
    sql: `SELECT a.*, l.summary AS last_summary, l.kind AS last_kind, a.id IN (SELECT id FROM crm_accounts WHERE ${FAIRE_CUSTOMER}) AS faire_customer FROM crm_accounts a
          LEFT JOIN crm_log l ON l.id = (SELECT id FROM crm_log WHERE account_id = a.id ORDER BY occurred_on DESC, id DESC LIMIT 1)
          WHERE a.next_follow_up IS NOT NULL AND a.next_follow_up <= ? AND a.stage NOT IN ('declined','lost')
          ORDER BY a.next_follow_up, a.name COLLATE NOCASE`,
    args: [on],
  }))
  const research = Number((await db.execute(`SELECT COUNT(*) AS n FROM crm_accounts WHERE needs_research = 1 AND stage NOT IN ('declined','lost')`)).rows[0]?.n ?? 0)
  return { today: on, due: rows, research }
}

// ─── Writing ─────────────────────────────────────────────────────────────────

const clean = (v: unknown, max = 2000): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t ? t.slice(0, max) : null
}

export class CrmError extends Error { constructor(msg: string, public status = 400) { super(msg) } }

export async function addLog(db: Client, accountId: number, kind: LogKind, summary: string, by: string, on = today(), channel: string | null = null) {
  await db.execute({ sql: `INSERT INTO crm_log (account_id, kind, summary, occurred_on, by, channel) VALUES (?, ?, ?, ?, ?, ?)`, args: [accountId, kind, summary.slice(0, 4000), on, by, channel] })
  await db.execute({ sql: `UPDATE crm_accounts SET last_activity_on = CASE WHEN last_activity_on IS NULL OR last_activity_on < ? THEN ? ELSE last_activity_on END, updated_at = datetime('now') WHERE id = ?`, args: [on, on, accountId] })
}

async function setFields(db: Client, id: number, f: Record<string, InValue>) {
  const keys = Object.keys(f)
  if (!keys.length) return
  await db.execute({ sql: `UPDATE crm_accounts SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`, args: [...keys.map(k => f[k]), id] })
}

async function mustGet(db: Client, id: number): Promise<Account> {
  const a = rowsOf<Account>(await db.execute({ sql: `SELECT * FROM crm_accounts WHERE id = ?`, args: [id] }))[0]
  if (!a) throw new CrmError('Account not found', 404)
  return a
}

/** Moves an account to a stage, sets the follow-up from the rules and logs the change. */
export async function changeStage(db: Client, id: number, stage: Stage, by: string, opts: { on?: string; why?: string } = {}) {
  if (!(STAGES as readonly string[]).includes(stage)) throw new CrmError('Unknown stage')
  const a = await mustGet(db, id)
  const on = opts.on && isDay(opts.on) ? opts.on : today()
  const f: Record<string, InValue> = { stage, ...followUpForStage(stage, on, a.kind) }
  if (stage === 'contacted') f.contacted_on = on
  if (stage !== 'declined') { f.decline_reason = null; f.decline_note = null }
  await setFields(db, id, f)
  if (stage !== 'prospect' && stage !== 'contacted') await dropFollowUps(db, id)
  if (a.stage !== stage) await addLog(db, id, 'stage', `${STAGE_LABEL[a.stage] ?? a.stage} → ${STAGE_LABEL[stage]}${opts.why ? `. ${opts.why}` : ''}`, by, on)
}

export interface ProspectIn {
  ref?: string; name?: string; kind?: string; type?: string; city?: string; region?: string; website?: string; instagram?: string
  email?: string; phone?: string; why_prospect?: string; why_convert?: string; first_step?: string; sources?: string
  people?: { name?: string; role?: string; email?: string; phone?: string; instagram?: string; source?: string }[]
  note?: string
  /** Kyle only: false when the record needs no research (a Klaviyo subscriber made into a prospect). */
  research?: boolean
}

const DETAIL_FIELDS = ['city', 'region', 'website', 'instagram', 'email', 'phone', 'why_prospect', 'why_convert', 'first_step', 'sources'] as const

function details(p: ProspectIn) {
  const f: Record<string, InValue> = {}
  for (const k of DETAIL_FIELDS) { const v = clean(p[k], k.startsWith('why') || k === 'sources' ? 4000 : 500); if (v !== null) f[k] = v }
  if (p.type && (TYPES as readonly string[]).includes(p.type)) f.type = p.type
  if (p.kind === 'business' || p.kind === 'person') f.kind = p.kind
  return f
}

async function addPeople(db: Client, id: number, people: ProspectIn['people']) {
  for (const x of (people ?? []).slice(0, 20)) {
    const name = clean(x?.name, 200)
    if (!name) continue
    const dupe = (await db.execute({ sql: `SELECT id FROM crm_people WHERE account_id = ? AND lower(name) = lower(?)`, args: [id, name] })).rows[0]
    if (dupe) continue
    await db.execute({ sql: `INSERT INTO crm_people (account_id, name, role, email, phone, instagram, source) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [id, name, clean(x.role, 200), clean(x.email, 200), clean(x.phone, 60), clean(x.instagram, 100), clean(x.source, 500)] })
  }
}

/**
 * Adds a prospect, or (for agents) fills in one that already exists with the same ref or name.
 * Kyle's own additions are marked "needs research". Declined accounts are never touched or re-added.
 */
export async function upsertProspect(db: Client, p: ProspectIn, by: string): Promise<{ id: number; status: 'added' | 'updated' | 'declined' }> {
  await ensureCrm(db)
  const name = clean(p.name, 200)
  if (!name) throw new CrmError('A prospect needs a name')
  const ref = clean(p.ref, 120)
  const existing = rowsOf<Account>(await db.execute({
    sql: `SELECT * FROM crm_accounts WHERE (? IS NOT NULL AND ref = ?) OR lower(name) = lower(?) ORDER BY id LIMIT 1`, args: [ref, ref, name] }))[0]
  if (existing) {
    if (existing.stage === 'declined') return { id: existing.id, status: 'declined' }
    const f = details(p)
    if (ref && !existing.ref) f.ref = ref
    await setFields(db, existing.id, f)
    await addPeople(db, existing.id, p.people)
    const note = clean(p.note, 2000)
    if (note) {
      const seen = (await db.execute({ sql: `SELECT 1 FROM crm_log WHERE account_id = ? AND summary LIKE ?`, args: [existing.id, `%${note}%`] })).rows[0]
      if (!seen) await addLog(db, existing.id, 'note', note, by)
    }
    return { id: existing.id, status: 'updated' }
  }
  const f = details(p)
  const res = await db.execute({
    sql: `INSERT INTO crm_accounts (ref, name, kind, stage, needs_research, added_by) VALUES (?, ?, ?, 'prospect', ?, ?)`,
    args: [ref, name, p.kind === 'person' ? 'person' : 'business', by === 'kyle' && p.research !== false ? 1 : 0, by],
  })
  const id = Number(res.lastInsertRowid)
  await setFields(db, id, f)
  await addPeople(db, id, p.people)
  await addLog(db, id, 'note', by === 'kyle' ? `Added by Kyle.${p.research === false ? '' : ' Needs research.'}${p.note ? ' ' + p.note : ''}` : `Added by ${AGENT_NAME[by] ?? by}.${p.note ? ' ' + p.note : ''}`, by)
  return { id, status: 'added' }
}

/** Sal fills in a prospect Kyle added, then clears "needs research". */
export async function completeResearch(db: Client, id: number, p: ProspectIn, by: string) {
  const a = await mustGet(db, id)
  if (a.stage === 'declined') throw new CrmError('This account was declined by Kyle')
  const f = details(p)
  f.needs_research = 0
  await setFields(db, id, f)
  await addPeople(db, id, p.people)
  await addLog(db, id, 'research', p.note?.trim() || 'Research done: why, contact details and a first step added.', by)
}

/** Kyle's edits to the details on the account page. */
export async function updateDetails(db: Client, id: number, p: ProspectIn & { name?: string; next_follow_up?: string | null; follow_up_note?: string | null }) {
  await mustGet(db, id)
  const f: Record<string, InValue> = {}
  for (const k of DETAIL_FIELDS) if (k in p) f[k] = clean(p[k], k.startsWith('why') || k === 'sources' ? 4000 : 500)
  if ('name' in p) { const n = clean(p.name, 200); if (!n) throw new CrmError('Name cannot be empty'); f.name = n }
  if ('type' in p) f.type = p.type && (TYPES as readonly string[]).includes(p.type) ? p.type : null
  if (p.kind === 'business' || p.kind === 'person') f.kind = p.kind
  if ('next_follow_up' in p) {
    if (p.next_follow_up !== null && !isDay(p.next_follow_up)) throw new CrmError('Follow-up date must be YYYY-MM-DD')
    f.next_follow_up = p.next_follow_up ?? null
  }
  if ('follow_up_note' in p) f.follow_up_note = clean(p.follow_up_note, 300)
  await setFields(db, id, f)
}

export const ACTIONS = ['sent', 'replied', 'visited', 'not_now', 'snooze', 'no_reply', 'decline', 'log', 'edit_log', 'delete_log', 'add_person', 'remove_person', 'stage', 'draft', 'clear_draft'] as const
export type ActionName = typeof ACTIONS[number]
export interface ActionIn {
  action?: string; on?: string; note?: string; reason?: string; how?: string; kind?: string; stage?: string; days?: number
  log_id?: number
  person?: { name?: string; role?: string; email?: string; phone?: string; instagram?: string; source?: string }; person_id?: number
  /** For 'sent': true when Kyle sent the suggested message; note then holds the text he sent. For 'draft': the new text. */
  draft?: boolean; text?: string; subject?: string; channel?: string; why?: string
  /** 'instagram' targets the Instagram message slot instead of the main suggested message (for sent, draft and clear_draft). */
  slot?: string
}

const HOW: Record<string, LogKind> = { email: 'email', faire_message: 'faire_message', visit: 'visit', call: 'call', instagram: 'instagram', text: 'text' }
export const DRAFT_CHANNELS = ['faire_message', 'email', 'instagram', 'text'] as const
export const CHANNEL_LABEL: Record<string, string> = { faire_message: 'Faire message', email: 'Email', instagram: 'Instagram DM', text: 'Text' }
/** What "reviewed" covers for the main suggested message: its subject and text. */
export const reviewKey = (subject: string | null, text: string | null) => `${subject ?? ''}\n${text ?? ''}`

const NO_DRAFT = { draft_text: null, draft_subject: null, draft_channel: null, draft_why: null, draft_by: null, draft_on: null }
const NO_IG = { ig_text: null, ig_why: null, ig_by: null, ig_on: null }

export interface DraftIn { text?: string; subject?: string; channel?: string; why?: string; followups?: string[] }

const FU_COLS = { email: ['fu_email_1', 'fu_email_2'], instagram: ['fu_ig_1', 'fu_ig_2'] } as const
const FU_DAY = ['5 days after the first message', '7 days after follow-up 1']

/** Stores the pre-written follow-ups for one channel (email or Instagram). Nothing is sent or shown until the first message is sent. */
export async function setFollowUps(db: Client, id: number, channel: string, list: unknown, by: string) {
  await ensureCrm(db)
  const a = await mustGet(db, id)
  if (a.stage === 'declined') throw new CrmError('This account is declined; no messages for it', 409)
  if (channel !== 'email' && channel !== 'instagram') throw new CrmError('Follow-ups are for the email or the Instagram message')
  const texts = (Array.isArray(list) ? list : []).slice(0, 2).map(t => clean(typeof t === 'string' ? t : '', 6000))
  if (!texts.some(Boolean)) throw new CrmError('Follow-ups need text')
  const [c1, c2] = FU_COLS[channel]
  await setFields(db, id, { [c1]: texts[0] ?? null, [c2]: texts[1] ?? null, fu_by: by, fu_on: today() })
}

/** Drops every unsent follow-up, and any promoted follow-up still sitting in a message slot. Called when the account replies, orders or is declined. */
export async function dropFollowUps(db: Client, id: number) {
  const a = await mustGet(db, id)
  const f: Record<string, InValue> = { fu_email_1: null, fu_email_2: null, fu_ig_1: null, fu_ig_2: null }
  if (a.draft_why?.startsWith('Follow-up')) Object.assign(f, NO_DRAFT)
  if (a.ig_why?.startsWith('Follow-up')) Object.assign(f, NO_IG)
  await setFields(db, id, f)
}

const logOf = async (db: Client, id: number) =>
  rowsOf<LogEntry>(await db.execute({ sql: `SELECT kind, channel, occurred_on FROM crm_log WHERE account_id = ?`, args: [id] }))

/** Sets a contacted shop's follow-up date from where its channels stand. `just` carries the count of the one just sent. */
async function reschedule(db: Client, id: number, just?: { lane: LaneKey; sent: number }) {
  const a = await mustGet(db, id)
  if (a.stage !== 'contacted') return
  const log = await logOf(db, id)
  const lanes = (['main', 'instagram'] as const).map(k => laneState(a, log, k))
  if (just) { const l = lanes.find(x => x.key === just.lane)!; if (just.sent > l.sent) l.sent = just.sent }
  // An IG-only shop can carry its message in the main slot; count that channel once.
  const next = scheduleFromLanes(lanes[0].channel === 'instagram' ? [lanes[1]] : lanes)
  if (next) await setFields(db, id, { ...next })
}

/** After a message went out on a channel, moves that channel's next follow-up into its (now empty) message slot. */
async function promoteFollowUp(db: Client, id: number, channel: 'email' | 'instagram', subject?: string | null) {
  const a = await mustGet(db, id)
  if (a.stage !== 'contacted') return
  const [c1, c2] = FU_COLS[channel]
  const col = a[c1] ? c1 : a[c2] ? c2 : null
  if (!col) return
  const idx = col === c1 ? 0 : 1
  const text = a[col]!
  const why = `Follow-up ${idx + 1} (${FU_DAY[idx]}), pre-written when the first message was drafted. Edit it if you like, then send it.`
  if (channel === 'instagram') {
    if (a.ig_text) return
    await setFields(db, id, { ig_text: text, ig_why: why, ig_by: a.fu_by ?? 'cso', ig_on: today(), [col]: null })
  } else {
    if (a.draft_text) return
    const base = (subject ?? '').replace(/^re:\s*/i, '').trim()
    await setFields(db, id, { draft_text: text, draft_subject: base ? `Re: ${base}` : null, draft_channel: 'email', draft_why: why, draft_by: a.fu_by ?? 'cso', draft_on: today(), [col]: null })
  }
}


/** Saves the account's suggested message (one at a time; a new one replaces the old). Channel instagram goes to its own second slot. Nothing is sent. */
export async function setDraft(db: Client, id: number, d: DraftIn, by: string) {
  await ensureCrm(db)
  const a = await mustGet(db, id)
  if (a.stage === 'declined') throw new CrmError('This account is declined; no messages for it', 409)
  const text = clean(d.text, 6000)
  if (!text) throw new CrmError('A suggested message needs text')
  const channel = (DRAFT_CHANNELS as readonly string[]).includes(d.channel ?? '') ? d.channel! : (a.draft_channel ?? (a.type === 'faire_retailer' ? 'faire_message' : 'email'))
  // An Instagram message has its own slot, so it sits beside the email instead of replacing it.
  if (channel === 'instagram') {
    await setFields(db, id, { ig_text: text, ig_why: clean(d.why, 1000) ?? (by === 'kyle' ? a.ig_why : null), ig_by: by, ig_on: today() })
    if (d.followups?.length) await setFollowUps(db, id, 'instagram', d.followups, by)
    return
  }
  await setFields(db, id, {
    draft_text: text, draft_subject: channel === 'email' ? clean(d.subject, 300) ?? (by === 'kyle' ? a.draft_subject : null) : null, draft_channel: channel,
    draft_why: clean(d.why, 1000) ?? (by === 'kyle' ? a.draft_why : null), draft_by: by, draft_on: today(),
  })
  if (d.followups?.length && channel === 'email') await setFollowUps(db, id, 'email', d.followups, by)
}

/** The one-tap actions on Today and the account page. Returns the updated account. */
export async function runAction(db: Client, id: number, x: ActionIn, by: string) {
  await ensureCrm(db)
  const a = await mustGet(db, id)
  const on = x.on && isDay(x.on) ? x.on : today()
  const note = clean(x.note, x.draft ? 6000 : 2000)
  switch (x.action) {
    case 'sent': {
      // A message went out. From a prospect (or a Not now retry) that is the first touch. While Contacted, the first
      // message on a channel is still a first message, whenever it goes; later ones on that channel are follow-ups.
      // When it was the suggested message, the log keeps the exact text Kyle sent and the suggestion is cleared.
      const ig = x.slot === 'instagram'
      const how = ig ? 'instagram' : HOW[x.how ?? ''] ?? HOW[x.draft ? a.draft_channel ?? '' : ''] ?? 'email'
      // The plain "Follow-up sent" button does not say which channel.
      const channel = ig || x.draft || x.how ? how : null
      const lane: LaneKey = channel === 'instagram' ? 'instagram' : 'main'
      const before = channel && a.stage === 'contacted' ? laneState(a, await logOf(db, id), lane).sent : 0
      if (x.draft) await setFields(db, id, ig ? NO_IG : NO_DRAFT)
      const outreach = ['prospect', 'not_now', 'contacted'].includes(a.stage)
      if (a.stage === 'prospect' || a.stage === 'not_now') {
        await addLog(db, id, how, note ?? 'First message sent.', by, on, channel)
        await changeStage(db, id, 'contacted', by, { on })
      } else if (a.stage === 'contacted' && (channel ? before === 0 : a.contacted_on === on)) {
        await addLog(db, id, how, note ?? 'Message sent.', by, on, channel)
      } else if (a.stage === 'contacted') {
        const sameDay = Number((await db.execute({ sql: `SELECT COUNT(*) AS n FROM crm_log WHERE account_id = ? AND kind = 'follow_up' AND occurred_on = ?`, args: [id, on] })).rows[0]?.n ?? 0) > 0
        await addLog(db, id, 'follow_up', note ?? (before <= 1 && a.follow_up_step <= 1 ? 'First follow-up sent.' : 'Follow-up sent.'), by, on, channel)
        if (!channel && !sameDay) await setFields(db, id, { ...followUpAfterSent(a, on) })
      } else {
        await addLog(db, id, how, note ?? 'Message sent.', by, on, channel)
        await setFields(db, id, { next_follow_up: addDays(on, 5), follow_up_note: 'Check for a reply', follow_up_step: 0 })
      }
      // The next pre-written follow-up for this channel takes the place of the message just sent.
      const chan = how === 'instagram' ? 'instagram' : how === 'email' ? 'email' : null
      if (chan) await promoteFollowUp(db, id, chan, a.draft_subject)
      // Each channel keeps its own pace; the shop's date is the soonest follow-up waiting.
      if (channel && outreach) await reschedule(db, id, { lane, sent: before + 1 })
      break
    }
    case 'replied': {
      // The buttons do not say how they replied, so the entry is a plain note that starts "They replied." and keeps what Kyle
      // typed (Kyle, 2026-12-15: it was being filed as an email). A channel is used only when the caller names one.
      const how = HOW[x.how ?? '']
      await addLog(db, id, how ?? 'note', how ? note ?? 'They replied.' : note ? `They replied. ${note}` : 'They replied.', by, on)
      if (!['first_order', 'repeat'].includes(a.stage)) await changeStage(db, id, 'replied', by, { on })
      else {
        // A customer who replied is in conversation, so the "check for a reply" nudge is done. The next prompt is the reorder
        // note, counted from the reply (Kyle can change the date on the account page, for example when they ask for a reminder).
        const f = followUpForStage('repeat', on, a.kind)
        await dropFollowUps(db, id)
        await setFields(db, id, { next_follow_up: f.next_follow_up, follow_up_note: f.next_follow_up ? 'Reorder note (30 days after they replied)' : null, follow_up_step: 0 })
      }
      break
    }
    case 'visited':
      await addLog(db, id, 'visit', note ?? 'Visited with a sample.', by, on)
      if (!['first_order', 'repeat'].includes(a.stage)) await changeStage(db, id, 'sample_visit', by, { on })
      else await setFields(db, id, { next_follow_up: addDays(on, 2), follow_up_note: 'Follow-up email (day 2)', follow_up_step: 0 })
      break
    case 'not_now':
      await changeStage(db, id, 'not_now', by, { on, why: note ?? undefined })
      break
    case 'no_reply': {
      // Kyle checked and there is nothing yet (Kyle, 2026-12-11). Logs what he saw and sets the next look.
      const faire = !!(await getAccount(db, id))?.account.faire_customer
      const days = Math.min(Math.max(Math.round(Number(x.days) || (faire ? FAIRE_RETRY_DAYS : 3)), 1), 60)
      const again = faire && days >= FAIRE_RETRY_DAYS
      const due = addDays(on, days)
      // The message is written once per order, so a shop never gets the same note twice.
      const written = Number((await db.execute({
        sql: `SELECT COUNT(*) AS n FROM crm_log WHERE account_id = ? AND summary LIKE 'No reply yet. Reaching out again%'
              AND occurred_on >= COALESCE((SELECT MAX(occurred_on) FROM crm_log WHERE account_id = ? AND kind = 'order'), '')`,
        args: [id, id],
      })).rows[0]?.n ?? 0) > 0
      await addLog(db, id, 'follow_up', `No reply yet. ${again ? 'Reaching out again' : 'Checking again'} in ${days} day${days === 1 ? '' : 's'}.${note ? ' ' + note : ''}`, by, on)
      await setFields(db, id, { next_follow_up: due, follow_up_note: again ? 'Reach out again (no reply)' : a.follow_up_note ?? 'Check for a reply' })
      // Never over a message that is already waiting.
      if (again && !written && !a.draft_text) {
        await setFields(db, id, {
          draft_text: faireSecondCheckIn(a.city), draft_subject: null, draft_channel: 'faire_message',
          draft_why: `Follow-up: second check-in, to send on or after ${due}.`, draft_by: 'cso', draft_on: on,
        })
      }
      break
    }
    case 'snooze': {
      const days = Math.min(Math.max(Math.round(Number(x.days) || 3), 1), 60)
      const base = a.next_follow_up && a.next_follow_up > on ? a.next_follow_up : on
      await setFields(db, id, { next_follow_up: addDays(base, days) })
      await addLog(db, id, 'follow_up', `Snoozed ${days} day${days === 1 ? '' : 's'}.${note ? ' ' + note : ''}`, by, on)
      break
    }
    case 'decline': {
      if (by !== 'kyle') throw new CrmError('Only Kyle can decline a prospect', 403)
      if (x.reason === 'closed') {
        // A closed store says nothing about what kind of shop fits, so no feedback is recorded for agents to learn from.
        const why = note ? `Store is closed: ${note}` : 'Store is closed.'
        await changeStage(db, id, 'declined', by, { why, on })
        await dropFollowUps(db, id)
        await setFields(db, id, { decline_reason: 'closed', decline_note: note || null, needs_research: 0, next_follow_up: null, follow_up_note: null })
      } else if (x.reason === 'already_contacted') {
        const how = HOW[x.how ?? ''] ?? 'email'
        await addLog(db, id, how, `Kyle had already reached out${x.how ? ` (${LOG_LABEL[how].toLowerCase()})` : ''}.${note ? ' ' + note : ''}`, by, on)
        await changeStage(db, id, 'contacted', by, { on })
        await setFields(db, id, { needs_research: 0 })
      } else if (x.reason === 'not_a_fit') {
        if (!note || note.length < 3) throw new CrmError('Say why it is not a fit, so the agents can learn from it')
        await recordFeedback(db, a, 'declined', note, by)
        await changeStage(db, id, 'declined', by, { why: note ? `Not a fit: ${note}` : 'Not a fit.' })
        await setFields(db, id, { decline_reason: 'not_a_fit', decline_note: note, needs_research: 0, next_follow_up: null, follow_up_note: null })
      } else throw new CrmError('Decline needs a reason: closed, already_contacted or not_a_fit')
      break
    }
    case 'log': {
      const kind = (LOG_KINDS as readonly string[]).includes(x.kind ?? '') ? x.kind as LogKind : 'note'
      if (!note) throw new CrmError('Write what happened')
      await addLog(db, id, kind, note, by, on)
      break
    }
    case 'edit_log': {
      // Kyle adds detail to an entry, such as the auto-logged "First message sent." Text and date only; the kind stays.
      if (by !== 'kyle') throw new CrmError('Only Kyle can edit the log', 403)
      const text = clean(x.note, 4000)
      if (!text) throw new CrmError('Write what happened')
      const row = (await db.execute({ sql: `SELECT id FROM crm_log WHERE id = ? AND account_id = ?`, args: [Number(x.log_id) || 0, id] })).rows[0]
      if (!row) throw new CrmError('That log entry was not found', 404)
      const day = x.on && isDay(x.on) ? x.on : null
      await db.execute({ sql: `UPDATE crm_log SET summary = ?, occurred_on = COALESCE(?, occurred_on), edited_at = datetime('now') WHERE id = ?`, args: [text, day, Number(row.id)] })
      break
    }
    case 'delete_log': {
      // Kyle removes a wrong or duplicate entry (Kyle, 2026-12-14). Only the entry goes: stage and dates stay as they are.
      // Order entries stay, because they come from Shopify and place shops on the Faire customers tab.
      if (by !== 'kyle') throw new CrmError('Only Kyle can delete log entries', 403)
      const row = (await db.execute({ sql: `SELECT id, kind FROM crm_log WHERE id = ? AND account_id = ?`, args: [Number(x.log_id) || 0, id] })).rows[0]
      if (!row) throw new CrmError('That log entry was not found', 404)
      if (String(row.kind) === 'order') throw new CrmError('Order entries come from Shopify and cannot be deleted')
      await db.execute({ sql: `DELETE FROM crm_log WHERE id = ?`, args: [Number(row.id)] })
      break
    }
    case 'add_person':
      if (!clean(x.person?.name, 200)) throw new CrmError('A person needs a name')
      await addPeople(db, id, [x.person ?? {}])
      break
    case 'remove_person':
      await db.execute({ sql: `DELETE FROM crm_people WHERE id = ? AND account_id = ?`, args: [Number(x.person_id) || 0, id] })
      break
    case 'stage': {
      if (!(STAGES as readonly string[]).includes(x.stage ?? '')) throw new CrmError('Unknown stage')
      await changeStage(db, id, x.stage as Stage, by, { on, why: note ?? undefined })
      break
    }
    case 'draft':
      await setDraft(db, id, { text: x.text, subject: x.subject, channel: x.slot === 'instagram' ? 'instagram' : x.channel, why: x.why }, by)
      break
    case 'review': {
      // Kyle has read the suggested message and is happy with it as written.
      if (by !== 'kyle') throw new CrmError('Only Kyle can mark a message reviewed', 403)
      const ig = x.slot === 'instagram'
      if (!(ig ? a.ig_text : a.draft_text)) throw new CrmError('There is no suggested message to review', 404)
      await setFields(db, id, ig ? { ig_ok: a.ig_text } : { draft_ok: reviewKey(a.draft_subject, a.draft_text) })
      break
    }
    case 'clear_draft': {
      const ig = x.slot === 'instagram'
      const followUp = a.stage === 'contacted' && (ig ? a.ig_why : a.draft_why)?.startsWith('Follow-up')
      await setFields(db, id, ig ? NO_IG : NO_DRAFT)
      // Skipping a follow-up hands the shop's date to the other channel.
      if (followUp) await reschedule(db, id)
      break
    }
    default:
      throw new CrmError('Unknown action')
  }
  return getAccount(db, id)
}

/** Keeps a snapshot of the prospect and Kyle's reason, so agents can learn from a decline or delete. */
export async function recordFeedback(db: Client, a: Account, action: 'declined' | 'deleted', reason: string, by: string) {
  await db.execute({
    sql: `INSERT INTO crm_feedback (action, account_name, account_ref, type, city, region, website, why_prospect, added_by, reason, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [action, a.name, a.ref ?? null, a.type, a.city ?? null, a.region ?? null, a.website ?? null, a.why_prospect ?? null, a.added_by ?? null, reason, by],
  })
}

export async function listFeedback(db: Client, limit = 200) {
  await ensureCrm(db)
  return rowsOf<{ id: number; action: string; account_name: string; type: string | null; city: string | null; region: string | null; why_prospect: string | null; added_by: string | null; reason: string; created_at: string }>(await db.execute({
    sql: `SELECT id, action, account_name, type, city, region, why_prospect, added_by, reason, created_at FROM crm_feedback ORDER BY id DESC LIMIT ?`, args: [Math.min(Math.max(limit, 1), 500)] }))
}

export async function deleteAccount(db: Client, id: number, reason: string, by = 'kyle') {
  const a = await mustGet(db, id)
  const why = reason.trim()
  if (why.length < 3) throw new CrmError('Say why you are deleting it, so the agents can learn from it')
  await recordFeedback(db, a, 'deleted', why, by)
  await db.execute({ sql: `DELETE FROM crm_log WHERE account_id = ?`, args: [id] })
  await db.execute({ sql: `DELETE FROM crm_people WHERE account_id = ?`, args: [id] })
  await db.execute({ sql: `DELETE FROM crm_accounts WHERE id = ?`, args: [id] })
}
