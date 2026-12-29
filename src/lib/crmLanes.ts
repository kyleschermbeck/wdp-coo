import { addDays } from './dateRange'
import type { Account, FollowUp, LogEntry } from './crm'

// Channel lanes (Kyle, 2026-12-29): the email and the Instagram message each move at their own pace. A first
// message that has not gone out yet stays a first message, however far the other channel has got.
// Where a channel stands is worked out from the history, so shops contacted before this carry over.

export type LaneKey = 'main' | 'instagram'

export interface Lane {
  key: LaneKey
  channel: string
  /** Messages already sent on this channel in this round of outreach. 0 means the first one is still to go. */
  sent: number
  lastSent: string | null
  /** The message waiting to be sent, if any. */
  text: string | null
  /** When the next message is due, counted from the last one sent on this channel. */
  due: string | null
  /** Follow-ups written ahead and not yet shown, in order. */
  queued: { n: number; text: string }[]
}

type LaneAccount = Pick<Account, 'stage' | 'contacted_on' | 'draft_text' | 'draft_channel' | 'draft_why' | 'ig_text' | 'ig_why' | 'fu_email_1' | 'fu_email_2' | 'fu_ig_1' | 'fu_ig_2'>
type LaneLog = Pick<LogEntry, 'kind' | 'channel' | 'occurred_on'>

export const CHANNEL_SHORT: Record<string, string> = { email: 'Email', instagram: 'Instagram', faire_message: 'Faire', text: 'Text' }

/** The gap before the next message: 5 days after the first, then 7. */
const gap = (sent: number) => (sent <= 1 ? 5 : 7)

export function laneState(a: LaneAccount, log: LaneLog[], key: LaneKey): Lane {
  const ig = key === 'instagram'
  const channel = ig ? 'instagram' : a.draft_channel ?? 'email'
  const text = ig ? a.ig_text : a.draft_text
  const why = (ig ? a.ig_why : a.draft_why) ?? ''
  const contacted = a.stage === 'contacted'
  const since = a.contacted_on ?? ''
  const days = contacted ? log.filter(l => (l.channel ?? l.kind) === channel && l.occurred_on >= since).map(l => l.occurred_on).sort() : []
  // Older follow-ups were logged without a channel; a waiting "Follow-up 2" still says two went out before it.
  const inSlot = contacted && text ? Number(why.match(/^Follow-up (\d)/)?.[1] ?? 0) : 0
  const sent = Math.max(days.length, inSlot)
  let lastSent: string | null = days[days.length - 1] ?? null
  if (sent > days.length) {
    const older = log.filter(l => l.kind === 'follow_up' && l.occurred_on >= since).map(l => l.occurred_on).sort()
    lastSent = [lastSent ?? since, older[older.length - 1] ?? ''].sort()[1] || null
  }
  const [f1, f2] = ig ? [a.fu_ig_1, a.fu_ig_2] : [a.fu_email_1, a.fu_email_2]
  const queued = [{ n: 1, text: f1 }, { n: 2, text: f2 }].filter((q): q is { n: number; text: string } => !!q.text)
  return { key, channel, sent, lastSent, text, due: sent && lastSent ? addDays(lastSent, gap(sent)) : null, queued }
}

/** Both lanes, when a shop's outreach runs on two channels. Otherwise null, and the page shows one message box as before. */
export function lanesFor(a: LaneAccount, log: LaneLog[]): Lane[] | null {
  if (a.stage !== 'prospect' && a.stage !== 'contacted') return null
  const lanes = [laneState(a, log, 'main'), laneState(a, log, 'instagram')]
  if (lanes[0].channel === 'instagram') return null
  return lanes.every(l => l.text || l.sent) ? lanes : null
}

/**
 * The shop's follow-up date after a message goes out: the soonest channel that has a follow-up waiting. When nothing is
 * waiting, it counts from the last message sent. Null when nothing has been sent.
 */
export function scheduleFromLanes(lanes: Lane[]): FollowUp | null {
  const live = lanes.filter(l => l.text && l.due && l.sent >= 1 && l.sent <= 2).sort((x, y) => x.due!.localeCompare(y.due!))[0]
  if (live) return { next_follow_up: live.due, follow_up_note: `${CHANNEL_SHORT[live.channel] ?? live.channel} follow-up ${live.sent}`, follow_up_step: live.sent }
  const sent = Math.max(0, ...lanes.map(l => l.sent))
  const last = lanes.map(l => l.lastSent ?? '').sort().pop()
  if (!sent || !last) return null
  if (sent === 1) return { next_follow_up: addDays(last, 5), follow_up_note: 'First follow-up (day 5)', follow_up_step: 1 }
  return { next_follow_up: addDays(last, 7), follow_up_note: sent === 2 ? 'Second follow-up' : 'No reply after two follow-ups: move to Not now?', follow_up_step: sent === 2 ? 2 : 3 }
}
