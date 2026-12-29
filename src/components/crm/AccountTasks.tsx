import Link from 'next/link'
import type { CsStatus } from '@/lib/csuite'
import { TASK_OWNERS } from '@/lib/csRoles'
import type { LogEntry } from '@/lib/crm'

// The Tasks card on a CRM account (Kyle, 2026-12-29): every ticket made for this shop, linking to it.
// A ticket belongs to a shop when its title starts with the shop's name (how Create a task titles them), or, if the shop was
// renamed since, when the account's history has the "Task A58 added: …" note and the ticket still ends with those words.

export interface TaskRef { num: number; title: string; status: CsStatus; owner: string; due: string | null }

const STATUS: Record<CsStatus, [string, string]> = {
  'waiting-on-you': ['Waiting on you', 'wait'], 'in-progress': ['In progress', 'prog'], todo: ['To do', 'todo'], blocked: ['Blocked', 'red'], done: ['Done', 'done'],
}

export function tasksFor(shop: string, log: Pick<LogEntry, 'summary'>[], tasks: TaskRef[]): TaskRef[] {
  const prefix = `${shop}: `.toLowerCase()
  const noted = log.map(l => /^Task A(\d+) added: (.+)/.exec(l.summary)).filter(m => m !== null)
  return tasks
    .filter(t => t.title.toLowerCase().startsWith(prefix) || noted.some(m => Number(m[1]) === t.num && t.title.endsWith(`: ${m[2]}`)))
    .sort((x, y) => Number(x.status === 'done') - Number(y.status === 'done') || y.num - x.num)
}

export function AccountTasks({ shop, tasks }: { shop: string; tasks: TaskRef[] }) {
  if (!tasks.length) return null
  const open = tasks.filter(t => t.status !== 'done').length
  return (
    <section className="card">
      <h3 className="card-h"><span>Tasks</span><span className="card-a">{open ? `${open} open` : 'All done'}</span></h3>
      {tasks.map(t => {
        const [label, cls] = STATUS[t.status] ?? STATUS.todo
        const what = t.title.toLowerCase().startsWith(`${shop}: `.toLowerCase()) ? t.title.slice(shop.length + 2) : t.title
        const owner = TASK_OWNERS.find(o => o.role === t.owner)?.label.split(',')[0] ?? t.owner
        return (
          <Link key={t.num} href={`/work/${t.num}`} className="crm-task">
            <span className="crm-task-t"><span className="key">A{t.num}</span> {what}</span>
            <span className="small muted">
              <span className={`pill ${cls}`}>{label}</span> {owner}
              {t.due ? ` · due ${new Date(t.due + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
            </span>
          </Link>
        )
      })}
    </section>
  )
}
