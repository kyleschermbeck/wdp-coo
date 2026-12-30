'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Lightbulb, MoreHorizontal, X } from 'lucide-react'
import { NAV, PHONE_TABS, SETTINGS, isActive } from './nav'
import { useBadges } from './useBadges'
import { useKeepAwake } from './useKeepAwake'
import './keep-awake.css'

// Phone navigation (Option A): four tabs and a More sheet with every other section, in the same groups as desktop.
export function BottomNav() {
  const pathname = usePathname()
  const badges = useBadges()
  // Lives here because the phone bar is on every screen, so the screen stays lit from page to page.
  const awake = useKeepAwake()
  // The sheet remembers the page it was opened on, so it closes by itself after navigating.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => setOpenOn((typeof v === 'function' ? v(open) : v) ? pathname : null)

  const inTabs = PHONE_TABS.some(t => isActive(pathname, t.href))

  return (
    <>
      {open && <div className="wdp-shade" onClick={() => setOpen(false)} />}
      <div className={`wdp-more${open ? ' open' : ''}`} aria-hidden={!open}>
        <div className="wdp-grab" />
        <div className="wdp-more-head">
          <span>All sections</span>
          <button onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button>
        </div>
        <button type="button" className="wdp-awake" role="switch" aria-checked={awake.on} onClick={awake.toggle} disabled={!awake.supported}>
          <Lightbulb size={17} strokeWidth={1.8} />
          <span className="lbl">
            Keep screen awake
            <small>
              {!awake.supported ? 'This phone’s browser can’t do this'
                : awake.refused ? 'Your phone said no. Check Low Power Mode.'
                : awake.on ? 'On while this app is on screen'
                : 'Your screen sleeps as usual'}
            </small>
          </span>
          <span className="sw" aria-hidden="true" />
        </button>
        <div className="wdp-more-body">
          {[...NAV, { title: null, items: [SETTINGS] }].map((g, i) => (
            <div key={i}>
              {g.title && <div className="wdp-grp">{g.title}</div>}
              {g.items.map(it => {
                const Icon = it.icon
                const count = it.badge ? badges[it.badge] : 0
                return (
                  <Link key={it.href} href={it.href} className={`wdp-nav${isActive(pathname, it.href) ? ' on' : ''}`}>
                    <Icon size={17} strokeWidth={1.8} />
                    <span className="lbl">{it.label}</span>
                    {count > 0 && <span className={`wdp-bd${it.badge === 'inventory' ? ' y' : ''}`}>{count}</span>}
                  </Link>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <nav className="wdp-pnav">
        {PHONE_TABS.map(t => {
          const Icon = t.icon
          const on = !open && isActive(pathname, t.href)
          const count = t.badge ? badges[t.badge] : 0
          return (
            <Link key={t.href} href={t.href} className={on ? 'on' : ''}>
              <span className="ic"><Icon size={20} strokeWidth={on ? 2.2 : 1.7} />{count > 0 && <span className={`dotn${t.badge === 'inventory' ? ' y' : ''}`}>{count}</span>}</span>
              {t.label}
            </Link>
          )
        })}
        <button className={open || !inTabs ? 'on' : ''} onClick={() => setOpen(v => !v)}>
          <span className="ic"><MoreHorizontal size={20} strokeWidth={1.8} /></span>
          More
        </button>
      </nav>
    </>
  )
}
