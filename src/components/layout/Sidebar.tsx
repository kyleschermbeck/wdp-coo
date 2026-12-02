'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { GlobalSearch } from './GlobalSearch'
import { NAV, SETTINGS, isActive, type BadgeKey, type NavItem } from './nav'
import { useBadges } from './useBadges'

function Item({ item, pathname, badges }: { item: NavItem; pathname: string; badges: Record<BadgeKey, number> }) {
  const on = isActive(pathname, item.href)
  const count = item.badge ? badges[item.badge] : 0
  const Icon = item.icon
  return (
    <Link href={item.href} className={`wdp-nav${on ? ' on' : ''}`} title={item.note}>
      <Icon size={15} strokeWidth={on ? 2.2 : 1.7} />
      <span className="lbl">{item.label}</span>
      {count > 0 && <span className={`wdp-bd${item.badge === 'inventory' ? ' y' : ''}`}>{count}</span>}
    </Link>
  )
}

// Desktop sidebar (Option A): grouped by what Kyle is doing. Phone uses BottomNav instead.
export function Sidebar() {
  const pathname = usePathname()
  const badges = useBadges()

  return (
    <aside className="wdp-side">
      <Link href="/today" className="wdp-brand">WDP<small>Tool</small></Link>
      <div className="wdp-search"><GlobalSearch /></div>
      <nav className="wdp-navlist">
        {NAV.map((g, i) => (
          <div key={i}>
            {g.title && <div className="wdp-grp">{g.title}</div>}
            {g.items.map(it => <Item key={it.href} item={it} pathname={pathname} badges={badges} />)}
          </div>
        ))}
      </nav>
      <div className="wdp-foot"><Item item={SETTINGS} pathname={pathname} badges={badges} /></div>
    </aside>
  )
}
