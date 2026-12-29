'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { AGENT_NAME, CHANNEL_LABEL, DRAFT_CHANNELS, STAGE_LABEL, TYPE_LABEL, reviewKey, type Account, type AccountType, type Stage } from '@/lib/crm'
import { DRAFT_EMOJI, withEmoji } from '@/lib/draftEmoji'
import { LINKED_RE, toEmailHtml, toPlain, urlsIn } from '@/lib/emailLinks'

// Small shared pieces for the CRM screens (A34). Styles live in src/app/(cs)/cs.css.

const STAGE_TONE: Record<Stage, string> = {
  prospect: 'todo', contacted: 'prog', replied: 'wait', sample_visit: 'sample', first_order: 'done', repeat: 'done',
  not_now: 'todo', lost: 'red', declined: 'red',
}
export const StagePill = ({ stage, closed }: { stage: Stage; closed?: boolean }) => <span className={`pill ${STAGE_TONE[stage] ?? 'todo'}`}>{closed ? 'Store closed' : STAGE_LABEL[stage] ?? stage}</span>
export const typeLabel = (t: AccountType | null) => (t ? TYPE_LABEL[t] ?? t : 'No type yet')

const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const fmtDay = (d: string | null) => (d ? fmt.format(new Date(d + 'T12:00:00Z')) : '')

/** "Due today", "3 days late" or "Dec 12" for a follow-up date. */
export function Due({ a, today }: { a: Pick<Account, 'next_follow_up' | 'follow_up_note'>; today: string }) {
  if (!a.next_follow_up) return <span className="muted">No follow-up set</span>
  const late = Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(a.next_follow_up + 'T12:00:00Z')) / 86400000)
  const when = late > 0 ? `${late} day${late === 1 ? '' : 's'} late` : late === 0 ? 'Due today' : fmtDay(a.next_follow_up)
  return <span className={late >= 0 ? 'due on' : 'due'}>{when}{a.follow_up_note ? <span className="muted"> &middot; {a.follow_up_note}</span> : null}</span>
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Request failed (${r.status})`)
  return j as T
}

export const act = (id: number, body: Record<string, unknown>) =>
  api(`/api/crm/accounts/${id}`, { method: 'POST', body: JSON.stringify(body) })

/** Buttons that fit the account's stage: what Kyle most likely did. The notes box goes into the log with whichever button he taps. */
export function QuickActions({ a, onDone, compact, hideSent }: { a: Pick<Account, 'id' | 'stage'> & { faire_customer?: number }; onDone: () => void; compact?: boolean; hideSent?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [days, setDays] = useState(a.faire_customer ? 30 : 3)
  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr(null)
    try { await act(a.id, { ...body, ...(note.trim() ? { note: note.trim() } : {}) }); setNote(''); onDone() } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const sentLabel = a.stage === 'prospect' ? 'Sent first message' : a.stage === 'contacted' ? 'Follow-up sent' : a.stage === 'not_now' ? 'Tried again' : 'Sent'
  const sm = compact ? ' sm' : ''
  if (a.stage === 'declined' || a.stage === 'lost') return null
  const checking = a.stage !== 'prospect'
  return (
    <div>
      {checking && <div className="small muted" style={{ margin: '8px 0 4px' }}>Checked for a reply? Write what you saw, then tap what happened.</div>}
      <textarea className="inp" rows={compact ? 2 : 3} value={note} onChange={e => setNote(e.target.value)} maxLength={1500}
        placeholder={checking ? 'Notes (optional): for example, "Left a voicemail" or "Owner said to try again after the holidays"' : 'Notes (optional)'} style={{ width: '100%', margin: '0 0 6px' }} />
      <div className="acts">
        {!hideSent && <button className={`btn dark${sm}`} disabled={!!busy} onClick={() => run('sent', { action: 'sent' })}>{busy === 'sent' ? 'Saving…' : sentLabel}</button>}
        <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('replied', { action: 'replied' })}>{checking ? 'They replied' : 'Replied'}</button>
        <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('visited', { action: 'visited' })}>Visited</button>
        {a.stage !== 'not_now' && <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('not_now', { action: 'not_now' })}>Not interested (Not now)</button>}
      </div>
      {checking && (
        <div className="acts" style={{ marginTop: 6 }}>
          <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('no_reply', { action: 'no_reply', days })}>{busy === 'no_reply' ? 'Saving…' : 'No reply yet'}</button>
          <label className="small muted">check again in{' '}
            <select className="inp" value={days} onChange={e => setDays(Number(e.target.value))} style={{ width: 'auto', display: 'inline-block' }}>
              {[2, 3, 5, 7, 14, 30].map(d => <option key={d} value={d}>{d} days</option>)}
            </select>
          </label>
        </div>
      )}
      {err && <span className="err">{err}</span>}
    </div>
  )
}

type DraftAccount = Pick<Account, 'id' | 'stage' | 'email' | 'instagram' | 'website' | 'phone' | 'draft_text' | 'draft_subject' | 'draft_channel' | 'draft_why' | 'draft_by' | 'draft_on' | 'draft_ok' | 'ig_ok' | 'gm_key' | 'ig_text' | 'ig_why' | 'ig_by' | 'ig_on'>

/**
 * The account's suggested message (Kyle, 2026-12-05). Agents write it straight into the CRM; Kyle reads it here,
 * edits if he likes, copies it, sends it himself (Faire, Gmail, Instagram) and taps "Sent it", which logs the exact text.
 * Nothing on this card sends anything. Remount with a key on draft_on + draft_text so edits reset when it changes.
 */
export function SuggestedMessage({ a, onDone, compact, slot, lane }: { a: DraftAccount; onDone: (r?: unknown) => void; compact?: boolean; slot?: 'instagram'; lane?: { title: string; folded: boolean } }) {
  // slot="instagram" shows the second suggested message (the Instagram DM that goes with the email) with its own buttons.
  const ig = slot === 'instagram'
  const dText = ig ? a.ig_text : a.draft_text
  const dWhy = ig ? a.ig_why : a.draft_why
  const dBy = ig ? a.ig_by : a.draft_by
  const dOn = ig ? a.ig_on : a.draft_on
  const [text, setText] = useState(dText ?? '')
  const [subject, setSubject] = useState(ig ? '' : a.draft_subject ?? '')
  const [open, setOpen] = useState(!compact && !lane?.folded)
  const [busy, setBusy] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const [editing, setEditing] = useState(false)
  const [emoji, setEmoji] = useState<string>(DRAFT_EMOJI[0])
  const draftChannel = ig ? 'instagram' : a.draft_channel ?? 'email'
  // "Sent via" defaults to the draft's channel, but a draft written for email on a shop with no email is usually sent by Instagram.
  // In a lane the channel is already chosen, so it stays.
  const [via, setVia] = useState(() => !lane && draftChannel === 'email' && !a.email && a.instagram ? 'instagram' : draftChannel)
  const [contacts, setContacts] = useState(false)
  const [cf, setCf] = useState({ email: a.email ?? '', instagram: a.instagram ?? '', website: a.website ?? '', phone: a.phone ?? '' })
  if (!dText || a.stage === 'declined') return null
  const channel = via
  const asPasted = channel === 'email'
  const missing = channel === 'email' && !a.email ? 'No email on file for this shop.' : channel === 'instagram' && !a.instagram ? 'No Instagram handle on file for this shop.' : null
  const changed = text !== (dText ?? '') || (!ig && subject !== (a.draft_subject ?? ''))
  const author = dBy === 'kyle' ? 'Edited by you' : `Suggested by ${AGENT_NAME[dBy ?? ''] ?? dBy ?? 'an agent'}`
  const slotArg = ig ? { slot: 'instagram' } : {}
  const inDrafts = !ig && a.gm_key === reviewKey(a.draft_subject, a.draft_text)
  // An agent's message is "Not reviewed" until Kyle marks it, or edits and saves it.
  const byAgent = dBy !== 'kyle'
  const reviewed = ig ? a.ig_ok === a.ig_text : a.draft_ok === reviewKey(a.draft_subject, a.draft_text)
  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setErr(null)
    try { onDone(await act(a.id, body)) } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const hasLinks = urlsIn(text).length > 0
  const hasLinked = text.search(LINKED_RE) >= 0
  const linkWords = () => {
    const el = box.current
    if (!el) return
    const from = el.selectionStart, to = el.selectionEnd
    const picked = text.slice(from, to), words = picked.trim()
    if (!words || /[\[\]\n]/.test(words)) { setErr('Highlight the words to link first (within one line).'); return }
    const url = window.prompt(`Web address for "${words}"`, 'https://')?.trim()
    if (!url) return
    if (!/^https?:\/\/[^\s()]+$/.test(url)) { setErr('That needs to be a full web address, like https://example.com'); return }
    setErr(null)
    setText(text.slice(0, from) + picked.replace(words, () => `[${words}](${url})`) + text.slice(to))
  }
  const copy = async () => {
    try {
      // Email keeps real hyperlinks when pasted. Faire messages, texts and DMs are plain text, where Faire links a pasted address itself.
      if (channel === 'email' && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([toEmailHtml(text)], { type: 'text/html' }), 'text/plain': new Blob([toPlain(text)], { type: 'text/plain' }) })])
      } else await navigator.clipboard.writeText(toPlain(text))
      setCopied(true); setTimeout(() => setCopied(false), 2000)
    } catch { setErr('Could not copy. Select the text and copy it by hand.') }
  }
  const saveContacts = async () => {
    setBusy('contacts'); setErr(null)
    try { await api(`/api/crm/accounts/${a.id}`, { method: 'PATCH', body: JSON.stringify(cf) }); setContacts(false); onDone() } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const push = async () => {
    if (inDrafts && !confirm('This message is already in your Gmail drafts. Make another copy?')) return
    setBusy('gmail'); setErr(null)
    try { onDone(await api(`/api/crm/accounts/${a.id}/gmail-draft`, { method: 'POST', body: JSON.stringify({ emoji }) })) }
    catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }
  const sentNote = channel === 'email' && subject.trim() ? `Subject: ${subject.trim()}\n\n${toPlain(text)}` : toPlain(text)
  const sm = compact ? ' sm' : ''
  return (
    <div className="draft">
      <div className="draft-h">
        <b>{lane ? lane.title : ig ? 'Suggested Instagram message' : 'Suggested message'}</b>
        {!lane && <span className="pill todo">{CHANNEL_LABEL[draftChannel] ?? draftChannel}</span>}
        {byAgent && (reviewed
          ? <span className="pill done">Reviewed</span>
          : <button type="button" className="pill wait pill-btn" disabled={!!busy || changed} onClick={() => run('review', { action: 'review', ...slotArg })}
              title={changed ? 'Save your edits first.' : "Click once you've read it and it's good as written."}>{busy === 'review' ? 'Saving…' : 'Not reviewed'}</button>)}
        <span className="muted small">{author}{dOn ? ` · ${fmtDay(dOn)}` : ''}</span>
      </div>
      {dWhy && (lane
        ? <details className="draft-why"><summary className="small muted">Why this message</summary><p className="small muted">{dWhy}</p></details>
        : <p className="small muted draft-why">{dWhy}</p>)}
      {!open ? (
        asPasted
          ? <p className="tx clamp2 draft-peek" onClick={() => setOpen(true)} dangerouslySetInnerHTML={{ __html: toEmailHtml(text) }} />
          : <p className="tx clamp2 draft-peek" onClick={() => setOpen(true)}>{text}</p>
      ) : (
        <div className="frm">
          {channel === 'email' && <label>Subject<input className="inp" value={subject} onChange={e => setSubject(e.target.value)} /></label>}
          {asPasted && !editing ? (
            <>
              <div className="draft-preview" dangerouslySetInnerHTML={{ __html: toEmailHtml(text) }} />
              <div className="acts"><button type="button" className="btn sm" onClick={() => setEditing(true)}>Edit message</button></div>
            </>
          ) : (
            <>
              <textarea ref={box} className="inp" rows={compact ? 6 : 9} value={text} onChange={e => setText(e.target.value)} aria-label={ig ? 'Suggested Instagram message' : 'Suggested message'} />
              {asPasted && (
                <div className="acts">
                  <button type="button" className="btn sm" onClick={linkWords} title="Highlight words in the message, then add the web address they should open.">Link words</button>
                  <button type="button" className="btn sm" onClick={() => setEditing(false)}>Done editing</button>
                </div>
              )}
              {!asPasted && (hasLinks || hasLinked) && <p className="small muted">{draftChannel === 'email'
                ? 'Choose "Sent via Email" below to see and copy it with linked words.'
                : 'Instagram and Faire messages are plain text, so the web address stays visible.'}</p>}
              {!asPasted && hasLinks && (
                <p className="small muted draft-links">Links in this message: {urlsIn(text).map((u, i) => <span key={u}>{i > 0 && ' · '}<a href={u} target="_blank" rel="noopener noreferrer">{u.replace(/^https?:\/\/(www\.)?/, '')}</a></span>)}</p>
              )}
            </>
          )}
        </div>
      )}
      {/* Email drafts only: a message written for Faire stays on Faire. */}
      {!ig && draftChannel === 'email' && channel === 'email' && a.email && !(lane && !open) && (
        <div className="draft-gmail">
          <button type="button" className={`btn dark${sm}`} disabled={!!busy || changed || !subject.trim()} onClick={push}>{busy === 'gmail' ? 'Making the draft…' : inDrafts ? 'Push again' : 'Push to Gmail'}</button>
          <select className="inp" value={emoji} onChange={e => setEmoji(e.target.value)} aria-label="Emoji for the subject" title="Added to the end of the subject">
            {DRAFT_EMOJI.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
          {inDrafts
            ? <span className="small muted"><span className="pill done">In Gmail drafts</span> <a href="https://mail.google.com/mail/#drafts" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>Open drafts</a> and press Send.</span>
            : <span className="small muted">{changed ? 'Save your edits first.' : <>Subject will read: <b>{withEmoji(subject.trim(), emoji)}</b></>}</span>}
        </div>
      )}
      {lane && !open ? <div className="acts"><button className="btn sm" onClick={() => setOpen(true)}>Read and send early</button></div> : <>
      <div className="acts">
        <button className={`btn${sm}`} onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <select className="inp" value={via} onChange={e => setVia(e.target.value)} aria-label="Sent via" title="How you actually sent it. This is what gets logged.">
          {DRAFT_CHANNELS.map(c => <option key={c} value={c}>Sent via {CHANNEL_LABEL[c] ?? c}</option>)}
        </select>
        <button className={`btn dark${sm}`} disabled={!!busy || !text.trim()} onClick={() => run('sent', { action: 'sent', draft: true, note: sentNote, how: channel, ...slotArg })}
          title="Tap after you've sent it yourself. Logs the exact text and sets the next follow-up.">{busy === 'sent' ? 'Saving…' : 'I sent it'}</button>
        {compact && !open && <button className={`btn${sm}`} onClick={() => setOpen(true)}>Read and edit</button>}
        {changed && <button className={`btn${sm}`} disabled={!!busy} onClick={() => run('draft', { action: 'draft', text, subject, ...slotArg })}>{busy === 'draft' ? 'Saving…' : 'Save edits'}</button>}
        {!compact && <button className={`btn${sm}`} disabled={!!busy} onClick={() => { if (confirm('Discard this suggested message?')) run('clear', { action: 'clear_draft', ...slotArg }) }}>Discard</button>}
        {compact && <Link className="small" href={`/crm/${a.id}`}>Open</Link>}
      </div>
      {missing && <p className="small muted">{missing} <button className="btn sm" onClick={() => setContacts(!contacts)}>{contacts ? 'Close' : 'Update contact info'}</button></p>}
      {!missing && <p className="small muted"><button className="btn sm" onClick={() => setContacts(!contacts)}>{contacts ? 'Close' : 'Update contact info'}</button></p>}
      {contacts && (
        <form className="frm" onSubmit={e => { e.preventDefault(); saveContacts() }}>
          <div className="two">
            <label>Email<input className="inp" value={cf.email} onChange={e => setCf({ ...cf, email: e.target.value })} placeholder="buyer@shop.com" /></label>
            <label>Instagram<input className="inp" value={cf.instagram} onChange={e => setCf({ ...cf, instagram: e.target.value })} placeholder="@handle" /></label>
          </div>
          <div className="two">
            <label>Website<input className="inp" value={cf.website} onChange={e => setCf({ ...cf, website: e.target.value })} placeholder="shopname.com" /></label>
            <label>Phone<input className="inp" value={cf.phone} onChange={e => setCf({ ...cf, phone: e.target.value })} placeholder="919-555-0100" /></label>
          </div>
          <div className="acts"><button className="btn dark" disabled={busy === 'contacts'}>{busy === 'contacts' ? 'Saving…' : 'Save contacts'}</button></div>
        </form>
      )}
      </>}
      {err && <p className="err">{err}</p>}
    </div>
  )
}
