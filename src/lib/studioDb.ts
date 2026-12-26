import type { Client } from '@libsql/client'
import { getDb } from './db'

const TABLES = [
  `CREATE TABLE IF NOT EXISTS studio_emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    preheader TEXT NOT NULL DEFAULT '',
    blocks TEXT NOT NULL DEFAULT '[]',
    klaviyo_template_id TEXT,
    klaviyo_pushed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS studio_designs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'Other',
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
]

let ready: Promise<unknown> | null = null

/**
 * The database for the Studio routes. The live database skips the app's setup step, so the Studio creates its own
 * tables the first time it is used.
 */
export async function studioDb(): Promise<Client> {
  const db = await getDb()
  ready ??= (async () => { for (const sql of TABLES) await db.execute(sql) })().catch(e => { ready = null; throw e })
  await ready
  return db
}
