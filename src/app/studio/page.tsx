'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Code, Copy, Download, ExternalLink, Plus, Trash2, Send, Check, Smartphone, Monitor } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import {
  BLOCK_DEFS, blockDef, brandCheck, campaignStarter, newBlock, renderEmail, sectionHtml,
  type BlockType, type EmailBlock,
} from '@/lib/studioEmail'
import { drawBanner } from '@/lib/studioBanner'
import { PhotoField } from '@/components/studio/PhotoField'

const FONT: React.CSSProperties = { fontFamily: "'Jost', system-ui, sans-serif" }
const SERIF: React.CSSProperties = { fontFamily: "'Cormorant Garamond', Georgia, serif" }
const CARD: React.CSSProperties = { background: '#fff', border: '1px solid rgba(216,210,198,0.6)', borderRadius: 12 }
const LABEL: React.CSSProperties = { ...FONT, fontSize: 10, fontWeight: 600, letterSpacing: '0.09em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.7)', margin: '0 0 6px' }
const INPUT: React.CSSProperties = { ...FONT, width: '100%', boxSizing: 'border-box', fontSize: 13, color: '#2C2C2C', padding: '8px 10px', border: '1px solid rgba(216,210,198,0.9)', borderRadius: 8, background: '#fff', outline: 'none' }
const BTN: React.CSSProperties = { ...FONT, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, padding: '8px 14px', borderRadius: 9, border: '1px solid rgba(216,210,198,0.9)', background: '#fff', color: '#2C2C2C', cursor: 'pointer' }
const BTN_DARK: React.CSSProperties = { ...BTN, background: '#2C2C2C', color: '#FAF9F6', border: '1px solid #2C2C2C' }
const ICON_BTN: React.CSSProperties = { background: 'none', border: 'none', padding: 4, cursor: 'pointer', color: '#747474', display: 'inline-flex' }

interface EmailRow {
  id: number
  name: string
  subject: string
  preheader: string
  blocks: string
  klaviyo_template_id: string | null
  klaviyo_pushed_at: string | null
  updated_at: string
}

interface DesignRow { id: number; title: string; url: string; kind: string; notes: string | null; created_at: string }

const DESIGN_KINDS = ['Instagram post', 'Instagram story', 'One-sheet', 'Deck', 'Email image', 'Label or packaging', 'Other']

function parseBlocks(raw: string): EmailBlock[] {
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : [] } catch { return [] }
}

// The list of drafts, or a plain reason why it could not be read. Without this a server error left the builder on
// "Loading…" for good.
async function fetchEmails(): Promise<EmailRow[]> {
  const res = await fetch('/api/studio/emails', { cache: 'no-store' })
  const data = await res.json().catch(() => null) as EmailRow[] | { error?: string } | null
  if (Array.isArray(data)) return data
  if (res.status === 401) throw new Error('Your sign-in ran out. Reload the page and sign in again.')
  throw new Error(data?.error ?? `The server answered ${res.status}.`)
}

export default function StudioPage() {
  const [tab, setTab] = useState<'email' | 'designs'>('email')
  return (
    <div className="page-wrap" style={{ maxWidth: 1320 }}>
      <PageHeader eyebrow="Create" title="Studio" subtitle="Build on-brand emails and keep your Canva designs in one place. Nothing here sends anything." />
      <div style={{ display: 'flex', gap: 22, borderBottom: '1px solid rgba(216,210,198,0.7)', marginBottom: 22 }}>
        {([['email', 'Email builder'], ['designs', 'Canva designs']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} style={{ ...FONT, background: 'none', border: 'none', cursor: 'pointer', padding: '10px 2px', fontSize: 13, fontWeight: tab === k ? 600 : 500, color: tab === k ? '#2C2C2C' : '#747474', borderBottom: tab === k ? '2px solid #C27A54' : '2px solid transparent', marginBottom: -1 }}>{label}</button>
        ))}
      </div>
      {tab === 'email' ? <EmailBuilder /> : <Designs />}
    </div>
  )
}

// ─── Email builder ────────────────────────────────────────────────────────────

function EmailBuilder() {
  const [emails, setEmails] = useState<EmailRow[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [id, setId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [preheader, setPreheader] = useState('')
  const [blocks, setBlocks] = useState<EmailBlock[]>([])
  const [dirty, setDirty] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop')
  const [addType, setAddType] = useState<BlockType>('text')
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [pushedAt, setPushedAt] = useState<string | null>(null)
  const [banners, setBanners] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState<string | null>(null) // the section whose HTML was just copied

  const load = useCallback(async (selectId?: number) => {
    const rows = await fetchEmails()
    setEmails(rows)
    const pick = rows.find(r => r.id === selectId) ?? rows[0]
    if (pick) select(pick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function select(r: EmailRow) {
    setId(r.id); setName(r.name); setSubject(r.subject); setPreheader(r.preheader)
    setBlocks(parseBlocks(r.blocks)); setDirty(false); setOpen(null); setNote(null); setPushedAt(r.klaviyo_pushed_at)
  }

  useEffect(() => {
    let alive = true
    fetchEmails().then(rows => {
      if (!alive) return
      setEmails(rows)
      if (rows[0]) select(rows[0])
    }).catch((e: Error) => { if (alive) setLoadError(e.message) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  // Draw the campaign banner for the preview whenever its words change.
  const bannerBlocks = JSON.stringify(blocks.filter(b => b.type === 'banner' && !b.imageUrl?.trim()))
  useEffect(() => {
    let alive = true
    const list = JSON.parse(bannerBlocks) as EmailBlock[]
    Promise.all(list.map(async b => [b.id, await drawBanner(b)] as const))
      .then(pairs => { if (alive) setBanners(Object.fromEntries(pairs)) })
      .catch(() => { /* the preview falls back to plain text */ })
    return () => { alive = false }
  }, [bannerBlocks])

  async function addEmail(body: { name: string; subject?: string; preheader?: string; blocks: EmailBlock[] }) {
    setBusy('new')
    const res = await fetch('/api/studio/emails', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const row = (await res.json()) as EmailRow
    await load(row.id)
    setBusy(null)
  }
  const createEmail = () => addEmail({ name: 'New email', blocks: campaignStarter() })
  const duplicateEmail = () => addEmail({ name: `${name} (copy)`, subject, preheader, blocks })

  async function save(): Promise<boolean> {
    if (id == null) return false
    setBusy('save')
    const res = await fetch(`/api/studio/emails/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, subject, preheader, blocks }) })
    setBusy(null)
    if (!res.ok) { setNote({ ok: false, text: 'Could not save. Try again.' }); return false }
    const row = (await res.json()) as EmailRow
    setEmails(prev => (prev ?? []).map(e => e.id === row.id ? row : e))
    setDirty(false)
    setNote({ ok: true, text: 'Saved.' })
    return true
  }

  async function remove() {
    if (id == null) return
    if (!window.confirm(`Delete "${name}"? This only deletes the draft in the Studio. Anything already in Klaviyo stays there.`)) return
    await fetch(`/api/studio/emails/${id}`, { method: 'DELETE' })
    setId(null); setBlocks([])
    await load()
  }

  async function pushToKlaviyo() {
    if (id == null) return
    const fixes = brandCheck(blocks, { subject, preheader }).filter(i => i.level === 'fix')
    const msg = `Push "${name}" to Klaviyo as a draft template?\n\nThis creates (or updates) one template in your Klaviyo template library. It does not create a campaign and sends nothing.` +
      (fixes.length ? `\n\nStill open on the brand check:\n- ${fixes.map(f => f.text).join('\n- ')}` : '')
    if (!window.confirm(msg)) return
    if (dirty && !(await save())) return
    setBusy('push')
    const bannerPng: Record<string, string> = {}
    for (const b of blocks) if (b.type === 'banner' && !b.imageUrl?.trim()) bannerPng[b.id] = await drawBanner(b)
    const res = await fetch(`/api/studio/emails/${id}/push`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true, bannerPng }) })
    const data = await res.json().catch(() => ({})) as { ok?: boolean; error?: string; updated?: boolean; template_id?: string; blocks?: EmailBlock[] }
    setBusy(null)
    if (!res.ok) { setNote({ ok: false, text: data.error ?? 'Klaviyo said no.' }); return }
    if (data.blocks) {
      const saved = data.blocks
      setBlocks(saved)
      setEmails(prev => (prev ?? []).map(e => e.id === id ? { ...e, name, subject, preheader, blocks: JSON.stringify(saved), klaviyo_template_id: data.template_id ?? e.klaviyo_template_id, klaviyo_pushed_at: new Date().toISOString() } : e))
    }
    setPushedAt(new Date().toISOString())
    setNote({ ok: true, text: data.updated ? 'Updated the draft template in Klaviyo. Open Klaviyo, Content, Templates to find it.' : 'Created a draft template in Klaviyo. Open Klaviyo, Content, Templates to find it. Nothing was sent.' })
  }

  const meta = useMemo(() => ({ subject, preheader }), [subject, preheader])
  const html = useMemo(() => renderEmail(blocks, meta, { forPreview: true, bannerSrc: banners }), [blocks, meta, banners])
  const issues = useMemo(() => brandCheck(blocks, meta), [blocks, meta])

  function mutate(fn: (b: EmailBlock[]) => EmailBlock[]) { setBlocks(prev => fn([...prev])); setDirty(true) }
  function setField(bid: string, key: string, value: string) { mutate(b => b.map(x => x.id === bid ? { ...x, [key]: value } : x)) }
  function move(i: number, d: -1 | 1) { mutate(b => { const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b }) }
  function dup(i: number) { mutate(b => { const c = { ...b[i], id: newBlock(b[i].type).id }; b.splice(i + 1, 0, c); return b }) }
  function del(i: number) { mutate(b => { b.splice(i, 1); return b }) }
  function add() { const nb = newBlock(addType); mutate(b => { const f = b.findIndex(x => x.type === 'footer'); if (f >= 0 && addType !== 'footer') b.splice(f, 0, nb); else b.push(nb); return b }); setOpen(nb.id) }

  async function copySection(b: EmailBlock) {
    try {
      await navigator.clipboard.writeText(sectionHtml(b))
      setCopied(b.id)
      setTimeout(() => setCopied(c => c === b.id ? null : c), 2500)
    } catch {
      setNote({ ok: false, text: 'The browser blocked copying. Click the button again.' })
    }
  }

  async function copyHtml() {
    await navigator.clipboard.writeText(renderEmail(blocks, meta))
    setNote({ ok: true, text: 'Copied the HTML. Paste it into a Klaviyo HTML template.' })
  }
  function download() {
    const blob = new Blob([renderEmail(blocks, meta)], { type: 'text/html' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'email'}.html`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  if (emails === null && loadError) {
    return (
      <div role="alert" style={{ ...CARD, padding: '24px 28px' }}>
        <p style={{ ...FONT, fontSize: 14, fontWeight: 600, color: '#9A3A2A', margin: '0 0 4px' }}>The email builder could not load your drafts.</p>
        <p style={{ ...FONT, fontSize: 13, color: '#747474', margin: '0 0 14px' }}>{loadError}</p>
        <button onClick={() => { setLoadError(null); setAttempt(a => a + 1) }} style={BTN_DARK}>Try again</button>
      </div>
    )
  }

  if (emails === null) return <p style={{ ...FONT, fontSize: 13, color: '#747474' }}>Loading…</p>

  if (emails.length === 0 || id == null) {
    return (
      <div style={{ ...CARD, padding: '36px 28px', textAlign: 'center' }}>
        <p style={{ ...SERIF, fontSize: 28, fontWeight: 700, margin: '0 0 6px', color: '#2C2C2C' }}>Build your first email</p>
        <p style={{ ...FONT, fontSize: 13, color: '#747474', margin: '0 0 18px' }}>It starts in your campaign layout: logo, banner, photos, text, button and sign-off. Change anything, preview it, and push it to Klaviyo as a draft.</p>
        <button onClick={createEmail} disabled={busy === 'new'} style={BTN_DARK}><Plus size={14} /> New email</button>
      </div>
    )
  }

  const fixes = issues.filter(i => i.level === 'fix')

  return (
    <div>
      {/* Top bar: which email, and what you can do with it */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 14 }}>
        <select value={id} onChange={e => { const r = emails.find(x => x.id === Number(e.target.value)); if (r && (!dirty || window.confirm('You have unsaved changes. Switch anyway?'))) select(r) }} style={{ ...INPUT, width: 'auto', minWidth: 200 }}>
          {emails.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <button onClick={createEmail} disabled={busy === 'new'} style={BTN}><Plus size={14} /> New email</button>
        <button onClick={duplicateEmail} disabled={busy === 'new'} style={BTN} title="Start a new email from this one"><Copy size={14} /> Duplicate</button>
        <div style={{ flex: 1 }} />
        {dirty && <span style={{ ...FONT, fontSize: 12, color: '#C27A54', fontWeight: 600 }}>Unsaved changes</span>}
        <button onClick={save} disabled={busy === 'save' || !dirty} style={{ ...BTN, opacity: dirty ? 1 : 0.5 }}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        <button onClick={copyHtml} style={BTN}><Copy size={14} /> Copy HTML</button>
        <button onClick={download} style={BTN}><Download size={14} /> Download</button>
        <button onClick={pushToKlaviyo} disabled={busy === 'push'} style={BTN_DARK} title="Creates a draft template in Klaviyo. Sends nothing."><Send size={14} /> {busy === 'push' ? 'Pushing…' : 'Push to Klaviyo as draft'}</button>
      </div>
      {note && <p role="status" style={{ ...FONT, fontSize: 12.5, margin: '0 0 12px', color: note.ok ? '#3A7A4A' : '#C94040', display: 'flex', alignItems: 'center', gap: 6 }}>{note.ok && <Check size={14} />}{note.text}</p>}
      {pushedAt && <p style={{ ...FONT, fontSize: 11.5, color: '#747474', margin: '0 0 12px' }}>Last pushed to Klaviyo {new Date(pushedAt.endsWith('Z') || pushedAt.includes('+') ? pushedAt : pushedAt.replace(' ', 'T') + 'Z').toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. Pushing again updates the same template.</p>}

      <div style={{ display: 'flex', gap: 22, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {/* Left: details and blocks */}
        <div style={{ flex: '1 1 420px', minWidth: 320, maxWidth: 560 }}>
          <div style={{ ...CARD, padding: 16, marginBottom: 14, display: 'grid', gap: 10 }}>
            <label><p style={LABEL}>Name (only you see this)</p><input value={name} onChange={e => { setName(e.target.value); setDirty(true) }} style={INPUT} /></label>
            <label><p style={LABEL}>Subject line</p><input value={subject} onChange={e => { setSubject(e.target.value); setDirty(true) }} style={INPUT} placeholder="What 2026 built" /></label>
            <label><p style={LABEL}>Preview text</p><input value={preheader} onChange={e => { setPreheader(e.target.value); setDirty(true) }} style={INPUT} placeholder="The grey line next to the subject" /></label>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {blocks.map((b, i) => {
              const def = blockDef(b.type)
              const isOpen = open === b.id
              return (
                <div key={b.id} style={{ ...CARD, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 10px' }}>
                    <button onClick={() => setOpen(isOpen ? null : b.id)} style={{ ...FONT, flex: 1, textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 2px' }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: '#2C2C2C', whiteSpace: 'nowrap' }}>{def.label}</span>
                      <span style={{ fontSize: 11.5, color: '#9A9A9A', marginLeft: 8 }}>{isOpen ? 'Close' : def.fields.length ? 'Edit' : ''}</span>
                    </button>
                    {b.type === 'text' && (
                      <button onClick={() => copySection(b)} title="Copy this section's HTML to paste into a Klaviyo block" style={{ ...BTN, padding: '5px 9px', fontSize: 11.5, marginRight: 4, flex: 'none', whiteSpace: 'nowrap', color: copied === b.id ? '#3A7A4A' : '#2C2C2C' }}>
                        {copied === b.id ? <><Check size={13} /> Copied</> : <><Code size={13} /> Copy HTML</>}
                      </button>
                    )}
                    <button aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0} style={{ ...ICON_BTN, opacity: i === 0 ? 0.3 : 1 }}><ArrowUp size={14} /></button>
                    <button aria-label="Move down" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} style={{ ...ICON_BTN, opacity: i === blocks.length - 1 ? 0.3 : 1 }}><ArrowDown size={14} /></button>
                    <button aria-label="Duplicate" onClick={() => dup(i)} style={ICON_BTN}><Copy size={14} /></button>
                    <button aria-label="Delete block" onClick={() => del(i)} style={ICON_BTN}><Trash2 size={14} /></button>
                  </div>
                  {isOpen && (
                    <div style={{ padding: '4px 14px 14px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, borderTop: '1px solid rgba(216,210,198,0.4)' }}>
                      {def.fields.length === 0 && <p style={{ ...FONT, fontSize: 12, color: '#747474', margin: '8px 0 0' }}>Nothing to edit here.</p>}
                      {b.type === 'giving' && <p style={{ ...FONT, fontSize: 12, color: '#747474', margin: '8px 0 0' }}>The sentence is locked to the approved giving claim. Only the heading changes.</p>}
                      {def.fields.map(f => f.kind === 'image' ? (
                        <PhotoField key={f.key} label={f.label} hint={f.hint} value={b[f.key] ?? ''} tall={b.type === 'productGrid'} onChange={v => setField(b.id, f.key, v)} inputStyle={INPUT} labelStyle={LABEL} />
                      ) : (
                        <label key={f.key}>
                          <p style={{ ...LABEL, marginTop: 8 }}>{f.label}</p>
                          {f.kind === 'textarea'
                            ? <textarea value={b[f.key] ?? ''} onChange={e => setField(b.id, f.key, e.target.value)} rows={6} style={{ ...INPUT, resize: 'vertical', lineHeight: 1.5 }} />
                            : <input value={b[f.key] ?? ''} onChange={e => setField(b.id, f.key, e.target.value)} style={INPUT} placeholder={f.kind === 'url' ? 'https://' : undefined} />}
                          {f.hint && <span style={{ ...FONT, fontSize: 11, color: '#9A9A9A' }}>{f.hint}</span>}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <select value={addType} onChange={e => setAddType(e.target.value as BlockType)} style={{ ...INPUT, width: 'auto', minWidth: 200 }}>
              {BLOCK_DEFS.map(d => <option key={d.type} value={d.type}>{d.label}</option>)}
            </select>
            <button onClick={add} style={BTN}><Plus size={14} /> Add block</button>
            <button onClick={remove} style={{ ...BTN, color: '#C94040', marginLeft: 'auto' }}><Trash2 size={14} /> Delete email</button>
          </div>
          <p style={{ ...FONT, fontSize: 11.5, color: '#9A9A9A', margin: '8px 0 0' }}>{blockDef(addType).blurb}</p>
        </div>

        {/* Right: preview and brand check */}
        <div style={{ flex: '1 1 460px', minWidth: 320 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'center' }}>
            <p style={{ ...LABEL, margin: 0, flex: 1 }}>Preview</p>
            <button onClick={() => setDevice('desktop')} aria-pressed={device === 'desktop'} style={{ ...BTN, padding: '6px 10px', background: device === 'desktop' ? 'rgba(194,122,84,0.12)' : '#fff' }}><Monitor size={14} /> Desktop</button>
            <button onClick={() => setDevice('phone')} aria-pressed={device === 'phone'} style={{ ...BTN, padding: '6px 10px', background: device === 'phone' ? 'rgba(194,122,84,0.12)' : '#fff' }}><Smartphone size={14} /> Phone</button>
          </div>
          <div style={{ ...CARD, padding: 12, background: '#F3EEE6' }}>
            {/* A new frame when the drawn banner arrives: changing a frame that is still loading can leave it white. */}
            <iframe key={blocks.filter(b => banners[b.id]).map(b => b.id).join()} title="Email preview" srcDoc={html} sandbox="" style={{ display: 'block', margin: '0 auto', width: device === 'phone' ? 375 : '100%', maxWidth: '100%', height: 760, border: '1px solid rgba(216,210,198,0.7)', borderRadius: 8, background: '#fff' }} />
          </div>

          <div style={{ ...CARD, padding: 16, marginTop: 14 }}>
            <p style={LABEL}>Brand check</p>
            {issues.length === 0 && <p style={{ ...FONT, fontSize: 13, color: '#3A7A4A', margin: 0, display: 'flex', gap: 6, alignItems: 'center' }}><Check size={14} /> Nothing to fix.</p>}
            {issues.map((it, i) => (
              <p key={i} style={{ ...FONT, fontSize: 12.5, lineHeight: 1.5, margin: '0 0 6px', color: it.level === 'fix' ? '#9A3A2A' : '#747474' }}>
                <strong style={{ fontWeight: 700 }}>{it.level === 'fix' ? 'Fix: ' : 'Note: '}</strong>{it.text}
              </p>
            ))}
            {fixes.length > 0 && <p style={{ ...FONT, fontSize: 11.5, color: '#9A9A9A', margin: '8px 0 0' }}>These are warnings. You can still push a draft, and the push shows this list first.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Canva designs ────────────────────────────────────────────────────────────

function embedUrl(u: string): string {
  // Canva's view-only embed form for a design shared by link. It only loads if the design is shared that way.
  return u.includes('embed') ? u : u.replace(/[?#].*$/, '').replace(/\/(edit|view)?\/?$/, '/view') + '?embed'
}

function Designs() {
  const [rows, setRows] = useState<DesignRow[] | null>(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [kind, setKind] = useState(DESIGN_KINDS[0])
  const [notes, setNotes] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [preview, setPreview] = useState<number | null>(null)

  const load = useCallback(async () => { setRows((await (await fetch('/api/studio/designs')).json()) as DesignRow[]) }, [])
  useEffect(() => {
    let alive = true
    fetch('/api/studio/designs').then(r => r.json()).then((d: DesignRow[]) => { if (alive) setRows(d) })
    return () => { alive = false }
  }, [])

  async function add() {
    setErr(null)
    const res = await fetch('/api/studio/designs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, url, kind, notes }) })
    if (!res.ok) { setErr(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not save.'); return }
    setTitle(''); setUrl(''); setNotes('')
    await load()
  }
  async function remove(id: number) {
    if (!window.confirm('Remove this link from the Studio? The design stays in Canva.')) return
    await fetch(`/api/studio/designs/${id}`, { method: 'DELETE' })
    if (preview === id) setPreview(null)
    await load()
  }

  return (
    <div>
      <div style={{ ...CARD, padding: 18, marginBottom: 18 }}>
        <p style={{ ...SERIF, fontSize: 24, fontWeight: 700, margin: '0 0 4px', color: '#2C2C2C' }}>Make it in Canva, keep it here</p>
        <p style={{ ...FONT, fontSize: 13, lineHeight: 1.6, color: '#747474', margin: '0 0 14px', maxWidth: 680 }}>
          Canva does not allow its editor to open inside other sites, so designs are made in Canva and filed here. Use the WDP brand kit in Canva (colors, fonts and logo) so everything matches. Paste a design&rsquo;s link below to keep it on this shelf, with a view-only preview when the design is shared by link.
        </p>
        <a href="https://www.canva.com/" target="_blank" rel="noopener noreferrer" style={{ ...BTN_DARK, textDecoration: 'none' }}><ExternalLink size={14} /> Open Canva</a>
      </div>

      <div style={{ ...CARD, padding: 16, marginBottom: 18 }}>
        <p style={LABEL}>Add a design</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Title, like Wrap-up email hero" style={INPUT} />
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://www.canva.com/design/…" style={INPUT} />
          <select value={kind} onChange={e => setKind(e.target.value)} style={INPUT}>{DESIGN_KINDS.map(k => <option key={k}>{k}</option>)}</select>
          <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Note (optional)" style={INPUT} />
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
          <button onClick={add} disabled={!title.trim() || !url.trim()} style={{ ...BTN_DARK, opacity: title.trim() && url.trim() ? 1 : 0.5 }}><Plus size={14} /> Add to shelf</button>
          {err && <span role="alert" style={{ ...FONT, fontSize: 12.5, color: '#C94040' }}>{err}</span>}
        </div>
      </div>

      {rows === null && <p style={{ ...FONT, fontSize: 13, color: '#747474' }}>Loading…</p>}
      {rows !== null && rows.length === 0 && <p style={{ ...FONT, fontSize: 13, color: '#747474' }}>Nothing on the shelf yet.</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows ?? []).map(r => (
          <div key={r.id} style={{ ...CARD, padding: 14 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <p style={{ ...FONT, fontSize: 14, fontWeight: 600, color: '#2C2C2C', margin: 0 }}>{r.title}</p>
                <p style={{ ...FONT, fontSize: 11.5, color: '#9A9A9A', margin: '2px 0 0' }}>{r.kind}{r.notes ? ` · ${r.notes}` : ''}</p>
              </div>
              <button onClick={() => setPreview(preview === r.id ? null : r.id)} style={BTN}>{preview === r.id ? 'Hide preview' : 'Preview'}</button>
              <a href={r.url} target="_blank" rel="noopener noreferrer" style={{ ...BTN, textDecoration: 'none' }}><ExternalLink size={14} /> Open in Canva</a>
              <button aria-label="Remove" onClick={() => remove(r.id)} style={ICON_BTN}><Trash2 size={15} /></button>
            </div>
            {preview === r.id && (
              <div style={{ marginTop: 12 }}>
                <iframe title={`Preview of ${r.title}`} src={embedUrl(r.url)} sandbox="allow-scripts allow-same-origin" style={{ width: '100%', height: 420, border: '1px solid rgba(216,210,198,0.7)', borderRadius: 8, background: '#FAF9F6' }} />
                <p style={{ ...FONT, fontSize: 11.5, color: '#9A9A9A', margin: '6px 0 0' }}>If this stays blank, the design is not shared by link yet. Open it in Canva and use Share, then Anyone with the link can view.</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
