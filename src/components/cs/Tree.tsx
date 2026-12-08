'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import type { CsAction, CsEpic } from '@/lib/csuite'
import { Av, Pill } from './ui'
import { StepBox } from './StepBox'

type Filter = 'open' | 'wait' | 'done' | 'all'
const FILTERS: [Filter, string][] = [['open', 'Open'], ['wait', 'Waiting on you'], ['done', 'Done'], ['all', 'All']]
const keep = (f: Filter, a: CsAction) => (f === 'open' ? a.status !== 'done' : f === 'wait' ? a.status === 'waiting-on-you' : f === 'done' ? a.status === 'done' : true)

// Epic > Ticket > Sub-task, like Jira. Click a row to open or close it. Click a ticket title for its page.
export function Tree({ epics, actions, controls = true, openEpics = [], initialFilter }: { epics: CsEpic[]; actions: CsAction[]; controls?: boolean; openEpics?: number[]; initialFilter?: Filter }) {
  const [filter, setFilter] = useState<Filter>(initialFilter ?? 'open')
  const [openE, setOpenE] = useState<Set<number>>(new Set(openEpics))
  const [openT, setOpenT] = useState<Set<number>>(new Set())
  const flip = (set: Set<number>, n: number, put: (s: Set<number>) => void) => { const s = new Set(set); if (s.has(n)) s.delete(n); else s.add(n); put(s) }
  const groups = [...epics.map(e => ({ e, list: actions.filter(a => a.epic === e.num) })), { e: null as CsEpic | null, list: actions.filter(a => !a.epic) }].filter(g => g.e || g.list.length)

  return (
    <div>
      {controls && (
        <div className="tb">
          <div className="chips">
            {FILTERS.map(([f, l]) => (
              <button key={f} className={`chip${filter === f ? ' on' : ''}`} onClick={() => { setFilter(f); if (f !== 'open') setOpenE(new Set(epics.map(e => e.num))) }}>{l}</button>
            ))}
          </div>
          <div className="chips">
            <button className="chip" onClick={() => { setOpenE(new Set(epics.map(e => e.num).concat(0))); setOpenT(new Set(actions.map(a => a.num ?? 0))) }}>Expand all</button>
            <button className="chip" onClick={() => { setOpenE(new Set()); setOpenT(new Set()) }}>Collapse all</button>
          </div>
        </div>
      )}
      <div className="tree">
        {groups.map(({ e, list }) => {
          const en = e?.num ?? 0
          const done = list.filter(a => a.status === 'done').length
          const waiting = list.filter(a => a.status === 'waiting-on-you').length
          const shown = list.filter(a => keep(filter, a))
          const isOpen = openE.has(en)
          const pct = list.length ? Math.round((100 * done) / list.length) : 0
          return (
            <div key={en}>
              <button className="tr ep" onClick={() => flip(openE, en, setOpenE)} aria-expanded={isOpen}>
                <ChevronRight size={15} className={`chev${isOpen ? ' o' : ''}`} />
                <span className="key">{e?.id ?? 'Other'}</span>
                <span className="tt">{e?.title ?? 'Not in an epic'}</span>
                <span className="meta">
                  {waiting > 0 && <span className="wdp-bd">{waiting}</span>}
                  {e && <Av role={e.owner} />}
                  <span className="cnt">{done}/{list.length}</span>
                  <span className="mini"><i style={{ width: `${pct}%` }} /></span>
                </span>
              </button>
              {isOpen && (shown.length === 0
                ? <div className="tr empty">No tickets for this filter.</div>
                : shown.map(a => {
                  const n = a.num ?? 0
                  const tOpen = openT.has(n)
                  const sd = a.steps.filter(s => s.done).length
                  return (
                    <div key={a.id}>
                      <div className="tr t" onClick={() => a.steps.length && flip(openT, n, setOpenT)} role="button" tabIndex={0}
                        onKeyDown={ev => { if (ev.key === 'Enter' && a.steps.length) flip(openT, n, setOpenT) }}>
                        <ChevronRight size={14} className={`chev${tOpen ? ' o' : ''}${a.steps.length ? '' : ' none'}`} />
                        <span className="key">A{a.num}</span>
                        <span className="tt"><Link href={`/work/${a.num}`} onClick={ev => ev.stopPropagation()} className="tlink">{a.title}</Link></span>
                        <span className="meta">
                          <span className="hide-ph"><Pill status={a.status} /></span>
                          <Av role={a.owner} />
                          <span className="cnt">{sd}/{a.steps.length}</span>
                        </span>
                      </div>
                      {tOpen && a.steps.map((s, i) => (
                        <div key={i} className="tr s">
                          <StepBox ticket={n} index={i} done={s.done} />
                          <span className="key">{a.num}.{i + 1}</span>
                          <span className={`tt${s.done ? ' strike' : ''}`}>{s.label}</span>
                          <span className="meta"><Av role={s.owner} /></span>
                        </div>
                      ))}
                    </div>
                  )
                }))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
