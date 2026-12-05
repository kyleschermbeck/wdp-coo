// The Q1 revenue plan's six streams and monthly split (wdp-c-suite ops/plans/revenue-plan-q1-2027.md, section 1.3,
// approved by Kyle 2026-12-04). Shared by the CRM Funnel tab's server and client code.

export const STREAMS = [
  { key: 'gifting', label: 'Business gifting', target: 2000 },
  { key: 'retail_link', label: 'New retailers through your link', target: 1500 },
  { key: 'faire_reorders', label: 'Faire reorders', target: 1200 },
  { key: 'site', label: 'Direct site', target: 1000 },
  { key: 'fundraising', label: 'Spring fundraising', target: 1000 },
  { key: 'faire_inbound', label: 'Faire marketplace, inbound', target: 800 },
] as const
export type StreamKey = typeof STREAMS[number]['key']
export const STREAM_KEYS = STREAMS.map(s => s.key) as readonly string[]
export const GOAL = 7500

/** The plan's ramp: about $3,500 in January, $5,500 in February, $7,500 from March. Null before January (no monthly target yet). */
export function monthPlan(month: string): number | null {
  if (month < '2027-01') return null
  if (month === '2027-01') return 3500
  if (month === '2027-02') return 5500
  return GOAL
}
