'use client'

import { useState } from 'react'
import { keywordList, seoChecks } from '@/lib/recipeNotes'

// Recipe Lab, Tips & SEO tab: everything that goes on the recipe's page on the site, ready to copy (Kyle, 2026-12-07).
// Page title and meta description go in the article's search listing settings in Shopify, and the keywords go in as the
// recipe's RecipeKit tags, which is where the page's Recipe schema takes its "keywords" from.

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
      style={{ borderColor: 'var(--wdp-border)', color: 'var(--wdp-ink-dim)', background: 'var(--wdp-surface)' }}
      disabled={!text}
      onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500) } catch { /* the field is selectable by hand */ } }}
    >{done ? 'Copied' : label}</button>
  )
}

export function SiteSeo({ title, excerpt, keywords }: { title: string; excerpt: string; keywords: string }) {
  const kws = keywordList(keywords)
  const checks = seoChecks({ title, excerpt, keywords })
  const all = [`Page title: ${title}`, `Meta description: ${excerpt}`, `Keywords: ${kws.join(', ')}`].join('\n')
  const row = (label: string, value: string, note?: string) => (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <p className="text-[10px] font-semibold text-ink/40 uppercase tracking-wide">{label}{note ? <span className="normal-case font-normal tracking-normal text-ink/30"> · {note}</span> : null}</p>
        <CopyBtn text={value} label="Copy" />
      </div>
      {value ? <p className="text-sm text-ink-dark/80 leading-snug">{value}</p> : <p className="text-xs italic text-ink/30">Not written yet</p>}
    </div>
  )
  return (
    <div className="rounded-xl p-4 space-y-3" style={{ background: 'var(--wdp-surface)', border: '1px solid var(--wdp-border)', boxShadow: 'var(--wdp-shadow)' }}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold text-ink/50 uppercase tracking-widest">Site SEO · for the recipe page</p>
        <CopyBtn text={all} label="Copy all" />
      </div>
      {row('Page title', title, `${title.length} characters`)}
      {row('Meta description', excerpt, `${excerpt.length} characters`)}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-[10px] font-semibold text-ink/40 uppercase tracking-wide">Keywords <span className="normal-case font-normal tracking-normal text-ink/30">· RecipeKit tags, main one first</span></p>
          <CopyBtn text={kws.join(', ')} label="Copy tags" />
        </div>
        {kws.length ? (
          <div className="flex flex-wrap gap-1.5">
            {kws.map((k, i) => (
              <span key={k} className="text-[11px] px-2 py-0.5 rounded-full border" style={{ borderColor: 'var(--wdp-border)', fontWeight: i === 0 ? 700 : 400 }}>{k}</span>
            ))}
          </div>
        ) : <p className="text-xs italic text-ink/30">No keywords yet. Add them on the Overview tab.</p>}
      </div>
      <ul className="space-y-0.5 pt-1">
        {checks.map(c => (
          <li key={c.label} className="text-[11px] flex gap-1.5 items-baseline" style={{ color: c.ok ? 'var(--wdp-ink-dim)' : 'inherit' }}>
            <span aria-hidden style={{ width: 12 }}>{c.ok ? '✓' : '○'}</span><span style={{ fontWeight: c.ok ? 400 : 600 }}>{c.label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
