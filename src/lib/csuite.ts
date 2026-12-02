import { getDb } from '@/lib/db'

// The published C-Suite state, kept as ONE row in the COO database (table csuite_snapshots).
// The app only reads it here. The only writer is the publish route, which needs its own secret.

export interface CsStep { label: string; owner: string | null; done: boolean }
export interface CsAction {
  num: number | null; epic?: number | null; attachments?: { title: string; kind: string }[]; id: string; title: string; kind: string; status: 'waiting-on-you' | 'in-progress' | 'todo' | 'blocked' | 'done'
  owner: string; coOwners: string[]; needs: string | null; steps: CsStep[]
}
export interface CsPriority {
  id: string; title: string; lane: string; owner: string; why: string | null; nextStep: string | null; cap: string | null; action: CsAction | null
}
export interface CsSnapshot {
  version: number; generatedAt: string; week: string | null; northStar: string | null
  names: Record<string, string>; hues: Record<string, string>
  priorities: CsPriority[]; timeboxed: CsPriority[]; parkingLot: { idea: string; lane: string | null }[]
  approvals: { section: string; title: string; why: string | null; recommended: string | null }[]
  actions: CsAction[]
  decisions?: { date: string; owner: string; decision: string }[]
  epics?: { num: number; id: string; title: string; owner: string }[]
  library?: { title: string; kind: string }[]
}

export type CsResult =
  | { state: 'ok'; snapshot: CsSnapshot; publishedAt: string }
  | { state: 'empty' }
  | { state: 'error' }

export const SNAPSHOT_TABLE_SQL =
  'CREATE TABLE IF NOT EXISTS csuite_snapshots (key TEXT PRIMARY KEY, json TEXT NOT NULL, published_at TEXT NOT NULL)'

export async function getCsuiteSnapshot(): Promise<CsResult> {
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
