import Link from 'next/link'
import type { ReactNode } from 'react'
import { FIRST, HUE, type CsStatus } from '@/lib/csuite'

// Small shared pieces for the C-Suite screens. Styles live in src/app/(cs)/cs.css.

export function Av({ role, size }: { role: string | null | undefined; size?: 'lg' }) {
  if (!role) return null
  if (role === 'kyle') return <span className="av you" title="You">YOU</span>
  const name = FIRST[role] ?? role
  return <span className={`av${size ? ' ' + size : ''}`} style={{ background: HUE[role] ?? '#D8D2C6' }} title={name}>{name[0]}</span>
}

const STATUS: Record<CsStatus, [string, string]> = {
  'waiting-on-you': ['Waiting on you', 'wait'], 'in-progress': ['In progress', 'prog'], todo: ['To do', 'todo'], blocked: ['Blocked', 'red'], done: ['Done', 'done'],
}
export function Pill({ status }: { status: CsStatus }) {
  const [label, cls] = STATUS[status] ?? STATUS.todo
  return <span className={`pill ${cls}`}>{label}</span>
}
export function Tag({ children, tone }: { children: ReactNode; tone?: 'wait' | 'prog' | 'todo' | 'done' | 'red' | 'sample' }) {
  return <span className={`pill ${tone ?? 'todo'}`}>{children}</span>
}

export const Key = ({ children, href }: { children: ReactNode; href?: string }) =>
  href ? <Link href={href} className="key">{children}</Link> : <span className="key">{children}</span>

export function Card({ title, aside, children, id }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="card" id={id}>
      {title && <h3 className="card-h"><span>{title}</span>{aside && <span className="card-a">{aside}</span>}</h3>}
      {children}
    </section>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="phead">
      <div><h1>{title}</h1>{sub && <p className="psub">{sub}</p>}</div>
      {actions && <div className="pact">{actions}</div>}
    </div>
  )
}
