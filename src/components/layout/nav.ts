import {
  Sun, TrendingUp, Megaphone, Package, FlaskConical, DollarSign,
  ListTree, BookOpen, Palette, Scale, UserRound, Globe, Activity, MessageCircle, Mail, Settings, Compass,
  type LucideIcon,
} from 'lucide-react'

// The one navigation map for the app (Option A, chosen by Kyle on 2026-12-02).
// Desktop sidebar and the phone bottom bar plus its More sheet both read this list.
export type BadgeKey = 'waiting' | 'inventory'
export interface NavItem { label: string; href: string; icon: LucideIcon; badge?: BadgeKey; note?: string }
export interface NavGroup { title: string | null; items: NavItem[] }

export const NAV: NavGroup[] = [
  { title: null, items: [{ label: 'Today', href: '/today', icon: Sun, badge: 'waiting' }] },
  { title: 'Grow', items: [
    { label: 'CRM', href: '/crm', icon: TrendingUp },
    { label: 'Landscape', href: '/landscape', icon: Compass },
    { label: 'Marketing', href: '/marketing', icon: Megaphone },
    { label: 'Studio', href: '/studio', icon: Palette },
  ] },
  { title: 'Operate', items: [
    { label: 'Inventory', href: '/inventory', icon: Package, badge: 'inventory' },
    { label: 'Recipe Lab', href: '/recipes', icon: FlaskConical },
  ] },
  { title: 'Money', items: [{ label: 'Margin and Finance', href: '/financials', icon: DollarSign }] },
  { title: 'Work', items: [
    { label: 'Epics and tickets', href: '/work', icon: ListTree },
    { label: 'Library', href: '/library', icon: BookOpen },
    { label: 'Decisions', href: '/decisions', icon: Scale },
    { label: 'Team', href: '/team', icon: UserRound },
    { label: 'Site changes', href: '/site', icon: Globe },
    { label: 'Activity', href: '/activity', icon: Activity },
  ] },
  // Still in the app until their removal checks pass (Tool Remap v1). Kept reachable, out of the way.
  { title: 'For now', items: [
    { label: 'Quick lookups', href: '/chat', icon: MessageCircle, note: 'In-app chat' },
    { label: 'Email', href: '/email', icon: Mail },
  ] },
]

export const SETTINGS: NavItem = { label: 'Settings', href: '/settings', icon: Settings }

// Phone bottom bar: four tabs plus More (Inventory in the middle, Kyle 2026-12-02). The CRM lives in More.
export const PHONE_TABS: NavItem[] = [
  { label: 'Today', href: '/today', icon: Sun, badge: 'waiting' },
  { label: 'Work', href: '/work', icon: ListTree },
  { label: 'Inventory', href: '/inventory', icon: Package, badge: 'inventory' },
  { label: 'Money', href: '/financials', icon: DollarSign },
]

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + '/')
}
