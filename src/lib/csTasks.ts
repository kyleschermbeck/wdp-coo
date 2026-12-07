import type { Client } from '@libsql/client'
import { getDb } from './db'
import { OWNER_ROLES } from './csRoles'
import type { CsAction, CsSnapshot, CsStep } from './csuite'

// Tasks and sub-tasks entered in the app (Kyle, 2026-12-07). Everything else about tickets stays read-only here.
// Tickets live in the C-Suite folder (ops/actions.json) and the app shows a published copy, so what Kyle does here is kept
// in two small tables and laid over that copy when a screen loads. The next publish pulls it back into actions.json
// (scripts/publish-csuite.mjs, through /api/csuite/tasks) and marks it pulled, so nothing is lost when the copy is replaced.
//   cs_new_tasks   tasks Kyle added: number, title, owner, epic, optional due date, sub-tasks (label + done)
//   cs_step_ticks  sub-tasks of existing tickets that Kyle ticked or unticked (by ticket, position and label)

let ready = false
async function ensure(db: Client) {
  if (ready) return
  await db.execute(`CREATE TABLE IF NOT EXISTS cs_new_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, num INTEGER NOT NULL, title TEXT NOT NULL, owner TEXT NOT NULL, epic INTEGER NOT NULL,
    due TEXT, steps TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT (datetime('now')), pulled_at TEXT)`)
  await db.execute(`CREATE TABLE IF NOT EXISTS cs_step_ticks (
    ticket INTEGER NOT NULL, step INTEGER NOT NULL, label TEXT NOT NULL, done INTEGER NOT NULL,
    set_at TEXT NOT NULL DEFAULT (datetime('now')), pulled_at TEXT, PRIMARY KEY (ticket, step))`)
  ready = true
}

const MAX_STEPS = 12
const MAX_PENDING = 50

export interface NewTaskInput { title?: unknown; owner?: unknown; epic?: unknown; due?: unknown; steps?: unknown }

const stepsOf = (json: unknown): CsStep[] => { try { return JSON.parse(String(json)) as CsStep[] } catch { return [] } }

/** Lays Kyle's not-yet-pulled tasks and ticks over a published snapshot. Never writes. */
export async function applyOverlay(snap: CsSnapshot): Promise<CsSnapshot> {
  const db = await getDb()
  await ensure(db)
  const tasks = (await db.execute(`SELECT id, num, title, owner, epic, due, steps FROM cs_new_tasks WHERE pulled_at IS NULL ORDER BY num`)).rows
  const ticks = (await db.execute(`SELECT ticket, step, label, done FROM cs_step_ticks WHERE pulled_at IS NULL`)).rows
  if (!tasks.length && !ticks.length) return snap
  const actions: CsAction[] = snap.actions.map(a => ({ ...a, steps: a.steps.map(s => ({ ...s })) }))
  const have = new Set(actions.map(a => a.num))
  for (const t of tasks) {
    const num = Number(t.num)
    if (have.has(num)) continue
    actions.push({
      num, id: `new-${num}`, epic: Number(t.epic), kind: 'Task', title: String(t.title), status: 'todo', owner: String(t.owner), coOwners: [],
      needs: null, due: t.due ? String(t.due) : null, steps: stepsOf(t.steps), pending: true,
    })
  }
  for (const k of ticks) {
    const s = actions.find(a => a.num === Number(k.ticket))?.steps[Number(k.step)]
    if (s && s.label === String(k.label)) s.done = Number(k.done) === 1
  }
  return { ...snap, actions }
}

/** Adds a task. `raw` is the published snapshot (without the overlay). Returns the new ticket number. */
export async function addTask(raw: CsSnapshot, input: NewTaskInput): Promise<number> {
  const title = String(input.title ?? '').trim().replace(/\s+/g, ' ')
  if (!title || title.length > 200) throw new Error('Give the task a title, up to 200 characters.')
  const owner = String(input.owner ?? 'kyle')
  if (!OWNER_ROLES.has(owner)) throw new Error('Pick who owns it.')
  const epic = Number(input.epic)
  if (!(raw.epics ?? []).some(e => e.num === epic)) throw new Error('Pick an epic.')
  const due = String(input.due ?? '').trim()
  if (due && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || isNaN(new Date(due + 'T12:00:00Z').getTime()))) throw new Error('The due date is not a date.')
  const labels = (Array.isArray(input.steps) ? input.steps : []).map(x => String(x).trim()).filter(Boolean)
  if (labels.length > MAX_STEPS || labels.some(l => l.length > 200)) throw new Error(`Up to ${MAX_STEPS} sub-tasks, 200 characters each.`)

  const db = await getDb()
  await ensure(db)
  const open = Number((await db.execute(`SELECT COUNT(*) AS n FROM cs_new_tasks WHERE pulled_at IS NULL`)).rows[0].n)
  if (open >= MAX_PENDING) throw new Error('Too many new tasks are waiting for Rosemary to file them.')
  const top = Math.max(raw.nextNum ? raw.nextNum - 1 : 0, ...raw.actions.map(a => a.num ?? 0), Number((await db.execute(`SELECT COALESCE(MAX(num), 0) AS n FROM cs_new_tasks`)).rows[0].n))
  const num = top + 1
  const steps: CsStep[] = labels.map(label => ({ label, owner, done: false }))
  await db.execute({ sql: `INSERT INTO cs_new_tasks (num, title, owner, epic, due, steps) VALUES (?, ?, ?, ?, ?, ?)`, args: [num, title, owner, epic, due || null, JSON.stringify(steps)] })
  return num
}

/** Ticks or unticks one sub-task. Works on tickets in the published plan and on tasks added here that are not filed yet. */
export async function setStep(raw: CsSnapshot, ticket: number, step: number, done: boolean): Promise<void> {
  const db = await getDb()
  await ensure(db)
  const published = raw.actions.find(a => a.num === ticket)
  if (published) {
    const s = published.steps[step]
    if (!s) throw new Error('No such sub-task.')
    await db.execute({
      sql: `INSERT INTO cs_step_ticks (ticket, step, label, done) VALUES (?, ?, ?, ?)
            ON CONFLICT(ticket, step) DO UPDATE SET label = excluded.label, done = excluded.done, set_at = datetime('now'), pulled_at = NULL`,
      args: [ticket, step, s.label, done ? 1 : 0],
    })
    return
  }
  const row = (await db.execute({ sql: `SELECT id, steps FROM cs_new_tasks WHERE num = ? AND pulled_at IS NULL`, args: [ticket] })).rows[0]
  if (!row) throw new Error('No such ticket.')
  const steps = stepsOf(row.steps)
  if (!steps[step]) throw new Error('No such sub-task.')
  steps[step].done = done
  await db.execute({ sql: `UPDATE cs_new_tasks SET steps = ? WHERE id = ?`, args: [JSON.stringify(steps), Number(row.id)] })
}

export interface PendingTask { id: number; num: number; title: string; owner: string; epic: number; due: string | null; steps: CsStep[] }
export interface PendingTick { ticket: number; step: number; label: string; done: boolean }

/** What Kyle did in the app that is not in actions.json yet. For the publish script. */
export async function pending(): Promise<{ tasks: PendingTask[]; ticks: PendingTick[] }> {
  const db = await getDb()
  await ensure(db)
  const tasks = (await db.execute(`SELECT id, num, title, owner, epic, due, steps FROM cs_new_tasks WHERE pulled_at IS NULL ORDER BY num`)).rows
  const ticks = (await db.execute(`SELECT ticket, step, label, done FROM cs_step_ticks WHERE pulled_at IS NULL ORDER BY ticket, step`)).rows
  return {
    tasks: tasks.map(t => ({ id: Number(t.id), num: Number(t.num), title: String(t.title), owner: String(t.owner), epic: Number(t.epic), due: t.due ? String(t.due) : null, steps: stepsOf(t.steps) })),
    ticks: ticks.map(k => ({ ticket: Number(k.ticket), step: Number(k.step), label: String(k.label), done: Number(k.done) === 1 })),
  }
}

/** The script has written these into actions.json and published. Marks them filed; `num` is the number they were filed under. */
export async function acknowledge(tasks: { id: number; num: number }[], ticks: { ticket: number; step: number; done: boolean }[]): Promise<void> {
  const db = await getDb()
  await ensure(db)
  for (const t of tasks) await db.execute({ sql: `UPDATE cs_new_tasks SET pulled_at = datetime('now'), num = ? WHERE id = ? AND pulled_at IS NULL`, args: [Number(t.num), Number(t.id)] })
  for (const k of ticks) await db.execute({ sql: `UPDATE cs_step_ticks SET pulled_at = datetime('now') WHERE ticket = ? AND step = ? AND done = ? AND pulled_at IS NULL`, args: [Number(k.ticket), Number(k.step), k.done ? 1 : 0] })
}

