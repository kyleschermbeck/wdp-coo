import type { Client, Row } from '@libsql/client'
import { getDb } from './db'

// Recipes on tickets (Kyle, 2026-12-07): a ticket such as A36 "Publish the sausage balls recipe to the site" belongs with
// its recipe in Recipe Lab. The app suggests a recipe when a ticket appears to be about it, and Kyle taps Attach or
// Not this one. Nothing attaches by itself, and a "Not this one" is remembered so the suggestion does not come back.
// Tickets live in the published C-Suite plan, recipes in the app database, so the link is stored here, by ticket number.

export interface RecipeRef { id: number; title: string; status: string }
export interface RecipeSuggestion extends RecipeRef { why: string }

let ready = false
async function ensure(db: Client) {
  if (ready) return
  await db.execute(`CREATE TABLE IF NOT EXISTS ticket_recipes (
    ticket_num INTEGER NOT NULL,
    recipe_id INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('attached', 'dismissed')),
    set_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (ticket_num, recipe_id)
  )`)
  ready = true
}

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'these', 'those', 'your', 'you', 'from', 'into', 'its', 'are', 'was', 'all', 'one',
  'just', 'out', 'off', 'get', 'got', 'goes', 'every', 'everything', 'best', 'good', 'more', 'time', 'want', 'recipe', 'recipes', 'site', 'post', 'page',
  'easy', 'classic', 'fancy', 'fast', 'main', 'event', 'low', 'slow', 'side', 'bright', 'short', 'sweet', 'crunch', 'air', 'knead', 'tonight', 'goals', 'home',
  'where', 'than', 'then', 'make', 'made'])
const RECIPEISH = /\b(recipe|recipes|cook|cooking|bake|baking|dish|menu|blog)\b/i

/** Lowercase words of 3+ letters, plurals folded, filler words dropped. */
export function words(s: string): string[] {
  return [...new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter(w => w.length >= 3 && !STOP.has(w)))]
}

/** Whether a ticket's text covers a recipe's title. Returns the reason, or null when it is not a match. */
export function matchRecipe(ticketText: string, recipe: { title: string }): string | null {
  const have = new Set(words(ticketText))
  const w = words(recipe.title)
  if (w.length < 2) return null
  const hits = w.filter(x => have.has(x))
  // A ticket that talks about a recipe can match on most of the title. Any other ticket must name the whole dish.
  if (hits.length < 2 || hits.length / w.length < (RECIPEISH.test(ticketText) ? 0.6 : 1)) return null
  return `The ticket mentions ${hits.join(', ')}`
}

export async function recipesForTicket(ticketNum: number, ticketText: string): Promise<{ attached: RecipeRef[]; suggested: RecipeSuggestion[] }> {
  const db = await getDb()
  await ensure(db)
  const links = (await db.execute({ sql: `SELECT recipe_id, status FROM ticket_recipes WHERE ticket_num = ?`, args: [ticketNum] })).rows
  const state = new Map(links.map(r => [Number(r.recipe_id), String(r.status)]))
  let rows: Row[]
  try { rows = (await db.execute(`SELECT id, title, status FROM recipes ORDER BY id`)).rows } catch { rows = [] }
  const attached: RecipeRef[] = []
  const suggested: RecipeSuggestion[] = []
  for (const r of rows) {
    const id = Number(r.id)
    const ref = { id, title: String(r.title), status: String(r.status) }
    const st = state.get(id)
    if (st === 'attached') { attached.push(ref); continue }
    if (st === 'dismissed') continue
    const why = matchRecipe(ticketText, ref)
    if (why) suggested.push({ ...ref, why })
  }
  return { attached, suggested: suggested.slice(0, 3) }
}

export async function setTicketRecipe(ticketNum: number, recipeId: number, action: 'attach' | 'dismiss') {
  const db = await getDb()
  await ensure(db)
  const found = (await db.execute({ sql: `SELECT 1 FROM recipes WHERE id = ?`, args: [recipeId] })).rows.length
  if (!found) throw new Error('Recipe not found')
  await db.execute({
    sql: `INSERT INTO ticket_recipes (ticket_num, recipe_id, status) VALUES (?, ?, ?)
          ON CONFLICT(ticket_num, recipe_id) DO UPDATE SET status = excluded.status, set_at = datetime('now')`,
    args: [ticketNum, recipeId, action === 'attach' ? 'attached' : 'dismissed'],
  })
}
