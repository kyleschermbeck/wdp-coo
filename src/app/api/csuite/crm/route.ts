import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { getDb } from '@/lib/db'
import { accountOrders, syncOrdersSafely } from '@/lib/crmOrders'
import { CrmError, STAGES, addLog, changeStage, completeResearch, dueFollowUps, getAccount, listAccounts, listFeedback, setDraft, setFollowUps, upsertProspect, type DraftIn, type ProspectIn, type Stage } from '@/lib/crm'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// The agents' door into the CRM (ticket A34). Same gate as /api/csuite/publish: the CSUITE_PUBLISH_SECRET
// bearer token, or a plain 404. What agents can do here, as Kyle decided on 2026-12-05:
// - read accounts, follow-ups and the prospects that need research;
// - add prospects (a declined account is never re-added) and fill in research on Kyle's additions;
// - add notes to the log;
// - leave a suggested message on an account (Kyle, 2026-12-05: straight in, he reviews it in the CRM; it is never sent from here);
// - change a stage only on Kyle's word: the request must carry his words, which go into the log.
// Agents cannot delete, decline, or send anything. Nothing here sends email or messages.

const AGENTS = new Set(['chief-of-staff', 'cso', 'cmo', 'coo', 'cfo', 'cto', 'customer-officer', 'creative-director'])
const MAX_PROSPECTS = 50

function secretOk(req: NextRequest): boolean {
  const secret = process.env.CSUITE_PUBLISH_SECRET
  if (!secret || secret.length < 32) return false
  const sent = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(sent)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

interface In {
  op?: string; agent?: string; view?: string; type?: string; q?: string; id?: number
  prospects?: ProspectIn[]; research?: ProspectIn; note?: string; kind?: string; stage?: string; kyleSaid?: string; on?: string
  drafts?: (DraftIn & { id?: number })[]
  items?: { id?: number; channel?: string; followups?: string[] }[]
}

export async function POST(req: NextRequest) {
  if (!secretOk(req)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  let x: In
  try { x = await req.json() } catch { return NextResponse.json({ error: 'Not JSON' }, { status: 400 }) }
  const agent = x.agent ?? ''
  if (!AGENTS.has(agent)) return NextResponse.json({ error: 'agent must be one of: ' + [...AGENTS].join(', ') }, { status: 400 })
  const db = await getDb()
  try {
    switch (x.op) {
      case 'list': await syncOrdersSafely(db); return NextResponse.json(await listAccounts(db, { view: x.view, type: x.type, q: x.q }))
      case 'get': {
        const r = await getAccount(db, Number(x.id))
        return r ? NextResponse.json({ ...r, ...(await accountOrders(db, Number(x.id))) }) : NextResponse.json({ error: 'Not found' }, { status: 404 })
      }
      case 'feedback': return NextResponse.json({ feedback: await listFeedback(db) })
      case 'due': await syncOrdersSafely(db); return NextResponse.json(await dueFollowUps(db))
      case 'add': {
        const list = Array.isArray(x.prospects) ? x.prospects : []
        if (!list.length) return NextResponse.json({ error: 'No prospects' }, { status: 400 })
        if (list.length > MAX_PROSPECTS) return NextResponse.json({ error: `At most ${MAX_PROSPECTS} per call` }, { status: 400 })
        const results = []
        for (const p of list) {
          try { results.push({ name: p.name, ...(await upsertProspect(db, p, agent)) }) }
          catch (e) { results.push({ name: p.name, status: 'failed', error: e instanceof CrmError ? e.message : String(e).slice(0, 200) }) }
        }
        return NextResponse.json({ results })
      }
      case 'research': {
        await completeResearch(db, Number(x.id), x.research ?? {}, agent)
        return NextResponse.json(await getAccount(db, Number(x.id)))
      }
      case 'note': {
        const id = Number(x.id)
        if (!(await getAccount(db, id))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
        if (!x.note?.trim()) return NextResponse.json({ error: 'Empty note' }, { status: 400 })
        const kind = ['note', 'research', 'faire_message', 'visit', 'call', 'instagram', 'text', 'email'].includes(x.kind ?? '') ? x.kind as 'note' : 'note'
        await addLog(db, id, kind, x.note.trim(), agent, x.on && /^\d{4}-\d{2}-\d{2}$/.test(x.on) ? x.on : undefined)
        return NextResponse.json(await getAccount(db, id))
      }
      case 'draft': {
        // One or more suggested messages: [{ id, text, channel, subject, why }]. Replaces any earlier suggestion.
        const list = Array.isArray(x.drafts) ? x.drafts : []
        if (!list.length) return NextResponse.json({ error: 'No drafts' }, { status: 400 })
        if (list.length > MAX_PROSPECTS) return NextResponse.json({ error: `At most ${MAX_PROSPECTS} per call` }, { status: 400 })
        const results = []
        for (const d of list) {
          try { await setDraft(db, Number(d.id), d, agent); results.push({ id: d.id, status: 'saved' }) }
          catch (e) { results.push({ id: d.id, status: 'failed', error: e instanceof CrmError ? e.message : String(e).slice(0, 200) }) }
        }
        return NextResponse.json({ results })
      }
      case 'followups': {
        // Pre-written follow-ups for a first message already in the CRM: [{ id, channel: email|instagram, followups: [day 5 text, day 12 text] }].
        const list = Array.isArray(x.items) ? x.items : []
        if (!list.length) return NextResponse.json({ error: 'No items' }, { status: 400 })
        if (list.length > MAX_PROSPECTS) return NextResponse.json({ error: `At most ${MAX_PROSPECTS} per call` }, { status: 400 })
        const results = []
        for (const d of list) {
          try { await setFollowUps(db, Number(d.id), String(d.channel ?? ''), d.followups, agent); results.push({ id: d.id, status: 'saved' }) }
          catch (e) { results.push({ id: d.id, status: 'failed', error: e instanceof CrmError ? e.message : String(e).slice(0, 200) }) }
        }
        return NextResponse.json({ results })
      }
      case 'stage': {
        // Only on Kyle's word, and never to Declined (that is Kyle's button).
        const said = x.kyleSaid?.trim()
        if (!said) return NextResponse.json({ error: 'Stage changes need kyleSaid: Kyle\'s own words asking for it' }, { status: 403 })
        if (!(STAGES as readonly string[]).includes(x.stage ?? '') || x.stage === 'declined') return NextResponse.json({ error: 'Unknown or not allowed stage' }, { status: 400 })
        await changeStage(db, Number(x.id), x.stage as Stage, agent, { on: x.on, why: `On Kyle's word: "${said.slice(0, 300)}"` })
        return NextResponse.json(await getAccount(db, Number(x.id)))
      }
      default:
        return NextResponse.json({ error: 'op must be list, get, due, add, research, note, draft or stage' }, { status: 400 })
    }
  } catch (e) {
    if (e instanceof CrmError) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
}
