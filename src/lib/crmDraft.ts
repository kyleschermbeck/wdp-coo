import type { Client } from '@libsql/client'
import { CrmError, ensureCrm, getAccount, reviewKey } from './crm'
import { DRAFT_EMOJI, withEmoji } from './draftEmoji'
import { toEmailHtml } from './emailLinks'
import { createHtmlDraft, gmailAccountEmail } from './gmail'

// "Push to Gmail" (Kyle, 2026-12-29): the account's suggested email becomes a Gmail draft he only has to send. Never sends.
// The draft's Gmail thread is remembered on the account, so when the Sent-folder check sees it go out, the CRM logs the
// message, clears the suggestion and moves the next follow-up up (crmGmail.ts).

const EXPECTED_ACCOUNT = (process.env.GMAIL_DRAFTS_ACCOUNT || 'hello@weeknightdinnerparty.com').toLowerCase()
const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/

export interface Gmail { account: () => Promise<string | null>; create: (to: string, subject: string, html: string) => Promise<{ draftId: string; threadId: string | null }> }
const realGmail: Gmail = { account: gmailAccountEmail, create: createHtmlDraft }

export async function pushToGmail(db: Client, id: number, emoji: string, gmail: Gmail = realGmail) {
  await ensureCrm(db)
  const found = await getAccount(db, id)
  if (!found) throw new CrmError('That account was not found', 404)
  const a = found.account
  if (a.stage === 'declined') throw new CrmError('This account is declined; no messages for it', 409)
  if (!a.draft_text || (a.draft_channel ?? 'email') !== 'email') throw new CrmError('There is no suggested email to push', 404)
  const to = (a.email ?? '').trim()
  if (!EMAIL.test(to)) throw new CrmError(to ? 'The email on file is not a single address. Fix it in Contact details.' : 'No email on file for this shop.')
  const subject = (a.draft_subject ?? '').replace(/[\r\n]+/g, ' ').trim()
  if (!subject) throw new CrmError('Give the message a subject first')

  const connected = await gmail.account()
  if (!connected) throw new CrmError('Gmail is not connected in the app', 409)
  if (connected.toLowerCase() !== EXPECTED_ACCOUNT) throw new CrmError(`The app is connected to a different Gmail than ${EXPECTED_ACCOUNT}. No draft was made.`, 409)

  const pick = (DRAFT_EMOJI as readonly string[]).includes(emoji) ? emoji : DRAFT_EMOJI[0]
  const finalSubject = withEmoji(subject, pick)
  const html = `<div dir="ltr">${toEmailHtml(a.draft_text)}</div>`
  const made = await gmail.create(to, finalSubject, html)
  await db.execute({
    sql: `UPDATE crm_accounts SET gm_thread = ?, gm_key = ?, gm_on = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
    args: [made.threadId, reviewKey(a.draft_subject, a.draft_text), id],
  })
  return { ...(await getAccount(db, id)), pushed: { to, subject: finalSubject } }
}
