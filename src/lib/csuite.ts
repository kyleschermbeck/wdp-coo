import { getDb } from '@/lib/db'
import { etDay } from './dateRange'
import { applyOverlay } from './csTasks'

// The published C-Suite state, kept as ONE row in the COO database (table csuite_snapshots).
// The app only reads it here. The only writer is the publish route, which needs its own secret.
// Snapshot version 2 carries everything the C-Suite dashboard shows: tickets, documents with their text,
// agents and inboxes, decisions, pipeline, site changes, focus and recent activity.

export type CsStatus = 'waiting-on-you' | 'in-progress' | 'todo' | 'blocked' | 'done'
export interface CsStep { label: string; owner: string | null; done: boolean }
export interface CsAttachment { id?: string; title: string; kind: string }
export interface CsAction {
  num: number | null; epic?: number | null; attachments?: CsAttachment[]; id: string; title: string; kind: string; status: CsStatus
  owner: string; coOwners: string[]; needs: string | null; steps: CsStep[]
  /** YYYY-MM-DD, set on tickets with a deadline (shows under Due today on the Today screen) */
  due?: string | null
  /** added in the app and not yet filed into the plan file by Rosemary's next publish */
  pending?: boolean
}
export interface CsPriority {
  id: string; title: string; lane: string; owner: string; why: string | null; nextStep: string | null; cap: string | null; action: CsAction | null
}
export interface CsEpic { num: number; id: string; title: string; owner: string }
export interface CsDecision { date: string; owner: string; decision: string; why?: string | null; for?: string | null }
export interface CsAgent {
  role: string; first: string; title: string; hue: string; description: string; mission: string; rules: string; owns: string[]
  inbox: string; inboxUpdated: string | null
}
export interface CsDocument {
  id: string; path: string; title: string; kind: string; group: string; owner: string | null; coOwners: string[]
  version: string | null; status: string | null; library: boolean; tickets: number[]; summary: string | null
  updated: string | null; body: string | null; note: string | null
}
export interface CsApproval { section: string; title: string; why: string | null; recommended: string | null; weighedIn?: string | null; disagreement?: string | null }
export interface CsActivity { ts: string; event: string; actor: string | null; to: string | null; file: string | null; preview: string | null }
export interface CsSiteChange { id: string; title: string; status: string; action: string | null; doc: string | null; files: string[]; notes: string | null }
export interface CsSnapshot {
  version: number; generatedAt: string; week: string | null; northStar: string | null
  /** the next free ticket number in the plan file; the app numbers new tasks from here */
  nextNum?: number
  names: Record<string, string>; hues: Record<string, string>
  priorities: CsPriority[]; timeboxed: CsPriority[]; parkingLot: { idea: string; lane: string | null }[]
  approvals: CsApproval[]
  actions: CsAction[]
  decisions?: CsDecision[]
  epics?: CsEpic[]
  library?: { title: string; kind: string }[]
  agents?: CsAgent[]
  documents?: CsDocument[]
  focus?: { topic?: string; building?: string; agents?: { name: string; role: string }[]; steps?: { label: string; owner: string; status: string }[] } | null
  pipeline?: { rows: Record<string, string>[]; updated: string | null }
  site?: { changes: CsSiteChange[]; store: string | null; domain: string | null; findings: unknown[]; drift: { checkedAt: string | null; ok: boolean | null; error: string | null } | null }
  activity?: CsActivity[]
}

export type CsResult =
  | { state: 'ok'; snapshot: CsSnapshot; publishedAt: string }
  | { state: 'empty' }
  | { state: 'error' }

export const SNAPSHOT_TABLE_SQL =
  'CREATE TABLE IF NOT EXISTS csuite_snapshots (key TEXT PRIMARY KEY, json TEXT NOT NULL, published_at TEXT NOT NULL)'

/** The published snapshot exactly as stored, without Kyle's app-side tasks and ticks laid over it. */
export async function getRawSnapshot(): Promise<CsResult> {
  try {
    const db = await getDb()
    const res = await db.execute({ sql: "SELECT json, published_at FROM csuite_snapshots WHERE key = 'today'", args: [] })
    const row = res.rows[0]
    if (!row) return { state: 'empty' }
    return { state: 'ok', snapshot: JSON.parse(String(row.json)) as CsSnapshot, publishedAt: String(row.published_at) }
  } catch (e) {
    // The table does not exist until the first publish, which counts as "nothing published yet".
    if (String((e as Error)?.message ?? e).includes('no such table')) return { state: 'empty' }
    return { state: 'error' }
  }
}

/** What every screen reads: the published snapshot with Kyle's app-side tasks and sub-task ticks laid over it. */
export async function getCsuiteSnapshot(): Promise<CsResult> {
  const r = await getRawSnapshot()
  if (r.state !== 'ok') return r
  try { return { ...r, snapshot: await applyOverlay(r.snapshot) } } catch { return r }
}

// ── small helpers shared by the C-Suite screens ─────────────────────────────
export const FIRST: Record<string, string> = { 'chief-of-staff': 'Rosemary', cso: 'Sal', cmo: 'Marti', coo: 'Ollie', cfo: 'Finny', cto: 'Tess', 'customer-officer': 'Cassie', 'creative-director': 'Cleo', kyle: 'You' }
export const HUE: Record<string, string> = { 'chief-of-staff': '#D8D2C6', cso: '#9BAE9A', cmo: '#78B7C5', coo: '#A0C66D', cfo: '#F0D77A', cto: '#BDBDBD', 'customer-officer': '#F8AFA8', 'creative-director': '#C9FF3F' }
export const firstName = (role: string | null | undefined) => (role ? FIRST[role] ?? FIRST[role.toLowerCase()] ?? role : '')
export const waitingItems = (s: CsSnapshot) => s.actions.filter(a => a.status === 'waiting-on-you')
/** Tickets due today (Eastern) or overdue, soonest first, with the day used. */
export function dueItems(s: CsSnapshot): { today: string; items: CsAction[] } {
  const today = etDay(Date.now())
  const items = s.actions.filter(a => a.due && a.due <= today && a.status !== 'done').sort((x, y) => String(x.due).localeCompare(String(y.due)))
  return { today, items }
}
export const waitingCount = (s: CsSnapshot) => waitingItems(s).length + s.approvals.length
export function whenET(iso: string | null | undefined) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'
}
export function dayET(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' })
}

// More than 36 hours since the last publish: the screens show a yellow note.
export function isStale(iso: string) {
  return Date.now() - new Date(iso).getTime() > 36 * 3600 * 1000
}
