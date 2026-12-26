import { etDay } from './dateRange'

// 1 Million Jars giving rates, in one place so margin, the Giving card and the Inventory page agree.
// Direct-site orders give $1 a jar to the cause the customer chose.
// Wholesale (Faire and direct wholesale) gives a smaller amount a jar, set by Finny and Kyle:
//   25 cents a jar until the end of 2026, then 50 cents a jar from 2027-01-01 (Kyle, 2026-12-23).
// Gifts are paid at the end of March and September, starting 2027 (Kyle, 2026-12-26). The rate step is on January 1.

export const DIRECT_PER_JAR = 1

/** Wholesale cents-a-jar steps, oldest first. An order uses the last step that started on or before its day. */
export const WHOLESALE_STEPS: { from: string; perJar: number }[] = [
  { from: '0000-01-01', perJar: 0.25 },
  { from: '2027-01-01', perJar: 0.5 },
]

/** Wholesale giving per jar for an Eastern calendar day (YYYY-MM-DD). */
export function wholesalePerJarOn(day: string): number {
  let rate = WHOLESALE_STEPS[0].perJar
  for (const s of WHOLESALE_STEPS) if (day >= s.from) rate = s.perJar
  return rate
}

/** Wholesale giving per jar today, for planning views like product margins. */
export function wholesalePerJarToday(): number {
  return wholesalePerJarOn(etDay(Date.now()))
}

/** Direct-site channel name used by the margin code. Everything else that sells jars is wholesale. */
export const DIRECT_CHANNEL = 'Direct site'

/** Giving for one order: jars x the rate for its channel and day. */
export function givingForOrder(channel: string, jars: number, createdAt: string | null | undefined): { amount: number; perJar: number; wholesale: boolean } {
  const wholesale = channel !== DIRECT_CHANNEL
  const perJar = wholesale ? wholesalePerJarOn(createdAt ? etDay(createdAt) : etDay(Date.now())) : DIRECT_PER_JAR
  return { amount: Math.round(jars * perJar * 100) / 100, perJar, wholesale }
}
