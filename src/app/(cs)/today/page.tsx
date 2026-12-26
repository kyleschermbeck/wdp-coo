import Link from 'next/link'
import { CsPage } from '@/components/cs/CsPage'
import { AddTaskButton } from '@/components/cs/AddTaskButton'
import { FollowUpsRow } from '@/components/crm/FollowUpsRow'
import { GmailSync } from '@/components/crm/GmailSync'
import { Progress, TrendBars } from '@/components/cs/TrendBars'
import { TicketSidebar } from '@/components/cs/TicketSidebar'
import { approvalPane, ticketPane } from '@/components/cs/WaitingItem'
import { Card, Empty } from '@/components/cs/ui'
import { dueFollowUps } from '@/lib/crm'
import { dayET, type CsAction } from '@/lib/csuite'
import { etDay } from '@/lib/dateRange'
import { getDb } from '@/lib/db'
import { momentum } from '@/lib/momentum'

// Today: the three focus areas for the week, then one ranked list of what to do next (Kyle, 2026-12-24).
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Today' }

const SHOW = 5
const AREAS: Record<number, { label: string; key: string; rank: number }> = {
  3: { label: 'Money', key: 'money', rank: 0 },
  5: { label: 'Direct orders', key: 'direct', rank: 1 },
  4: { label: 'Wholesale', key: 'wholesale', rank: 2 },
}
const rank = (a: CsAction) => AREAS[a.epic ?? 0]?.rank ?? 3

// Dated work first (soonest on top), then by focus area.
function byUrgency(a: CsAction, b: CsAction) {
  if (!!a.due !== !!b.due) return a.due ? -1 : 1
  return String(a.due ?? '').localeCompare(String(b.due ?? '')) || rank(a) - rank(b) || (a.num ?? 0) - (b.num ?? 0)
}

function countdown(due: string, today: string) {
  const n = Math.round((Date.parse(due) - Date.parse(today)) / 86400000)
  if (n < 0) return `${-n} day${n === -1 ? '' : 's'} late`
  return n === 0 ? 'Due today' : n === 1 ? '1 day left' : `${n} days left`
}

function NextCard({ a, today }: { a: CsAction; today: string }) {
  const area = AREAS[a.epic ?? 0]
  const next = (a.needs ?? a.steps.find(x => !x.done)?.label ?? a.title).replace(/^Kyle:\s*/, '')
  return (
    <>
      <div className="nc-top">
        {area && <span className={`area ${area.key}`}>{area.label}</span>}
        {a.due && <span className={`pill ${a.due <= today ? 'red' : 'todo'}`} title={`Due ${dayET(`${a.due}T12:00:00Z`)}`}>{countdown(a.due, today)}</span>}
      </div>
      <div className="nc-title">{next}</div>
      <div className="nc-ref">A{a.num} &middot; {a.title}</div>
      <Progress done={a.steps.filter(x => x.done).length} total={a.steps.length} />
    </>
  )
}

const TRENDS = {
  'focus-money': { key: 'sales', unit: 'in sales', money: true, area: 'money' },
  'focus-direct': { key: 'online', unit: 'online orders', money: false, area: 'direct' },
  'focus-wholesale': { key: 'wholesaleJars', unit: 'wholesale jars', money: false, area: 'wholesale' },
} as const

async function trends() {
  try { return await momentum(await getDb(), Date.now()) } catch (e) { console.error('Today trends failed', e); return null }
}

// Today and a week out, as Eastern dates.
function days() {
  const now = Date.now()
  return { today: etDay(now), soon: etDay(now + 7 * 86400 * 1000) }
}

async function followUpCount() {
  try { return (await dueFollowUps(await getDb())).due.length } catch { return 0 }
}

export default async function TodayPage() {
  const [followUps, trend] = await Promise.all([followUpCount(), trends()])
  const { today, soon } = days()
  return (
    <CsPage title="Today" sub="This week's focus and what to do next." actions={<AddTaskButton />}>
      {s => {
        // What needs Kyle: tickets waiting on him, anything due within a week, and tasks he just added.
        const open = s.actions
          .filter(a => a.status !== 'done' && (a.status === 'waiting-on-you' || (!!a.due && a.due <= soon) || (a.pending && a.owner === 'kyle')))
          .sort(byUrgency)
        const slots = followUps > 0 ? SHOW - 1 : SHOW
        const first = open.slice(0, slots)
        const rest = open.slice(slots)
        const items = first.map(a => ticketPane(a, s.epics ?? [], <NextCard a={a} today={today} />))
        const more = [...s.approvals.map(approvalPane), ...rest.map(a => ticketPane(a, s.epics ?? [], <NextCard a={a} today={today} />))]
        // Follow-ups are due today, so they sit after anything overdue or due today.
        const at = first.filter(a => a.due && a.due <= today).length
        return (
          <div className="today">
            <div className="sec-h"><h3>This week&apos;s focus</h3>{s.week && <span>week of {s.week}</span>}</div>
            {s.priorities.length === 0 && <Empty>No focus set.</Empty>}
            <div className="focus">
              {s.priorities.map(p => {
                const t = TRENDS[p.id as keyof typeof TRENDS]
                return (
                  <div className={`focus-card ${t?.area ?? ''}`} key={p.id}>
                    <h4>{p.title}</h4>
                    {t && trend && <TrendBars trend={trend[t.key]} unit={t.unit} money={t.money} title={p.title} area={t.area} />}
                    <p>{p.nextStep ?? p.why}</p>
                    {p.action?.num && (
                      <Link className="focus-link" href={`/work/${p.action.num}`}>
                        <span className="key">A{p.action.num}</span>
                        <Progress done={p.action.steps.filter(x => x.done).length} total={p.action.steps.length} />
                      </Link>
                    )}
                  </div>
                )
              })}
            </div>
            <Card title="Do next" aside={<Link href="/crm">Open CRM</Link>}>
              <GmailSync />
              {items.length + more.length === 0 && followUps === 0 && <Empty>Nothing is waiting on you.</Empty>}
              <TicketSidebar
                items={items}
                gridClass="next-grid"
                moreGridClass="more-grid"
                insert={followUps > 0 ? { at, node: <FollowUpsRow key="follow-ups" initial={followUps} /> } : undefined}
                more={more}
                moreLabel={`${more.length} more waiting on you`}
              />
            </Card>
            <p className="today-links">
              <Link href="/work">All work</Link>
              <Link href="/decisions">Decisions</Link>
              <Link href="/library">Library</Link>
            </p>
          </div>
        )
      }}
    </CsPage>
  )
}
