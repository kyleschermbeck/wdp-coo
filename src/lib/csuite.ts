import { createClient } from '@libsql/client'

// Read-only access to the published C-Suite state. It lives in its own small database, separate from the
// COO tool's database, so the key used here (a read-only token) can only read that one row.
// The C-Suite's publish script is the only writer.

export interface CsStep { label: string; owner: string | null; done: boolean }
export interface CsAction {
  num: number | null; id: string; title: string; kind: string; status: 'waiting-on-you' | 'in-progress' | 'todo' | 'blocked' | 'done'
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
}

export type CsResult =
  | { state: 'ok'; snapshot: CsSnapshot; publishedAt: string }
  | { state: 'not_configured' }
  | { state: 'empty' }
  | { state: 'error' }

export async function getCsuiteSnapshot(): Promise<CsResult> {
  const url = process.env.CSUITE_DATABASE_URL
  if (!url) return { state: 'not_configured' }
  try {
    const client = createClient({ url, authToken: process.env.CSUITE_READ_TOKEN })
    const res = await client.execute({ sql: "SELECT json, published_at FROM snapshots WHERE key = 'today'", args: [] })
    client.close()
    const row = res.rows[0]
    if (!row) return { state: 'empty' }
    return { state: 'ok', snapshot: JSON.parse(String(row.json)) as CsSnapshot, publishedAt: String(row.published_at) }
  } catch {
    return { state: 'error' }
  }
}
