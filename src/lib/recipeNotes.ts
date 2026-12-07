// Recipe Lab (Kyle, 2026-12-07): every recipe post carries five required parts next to the SEO heading and excerpt.
//   Keywords           SEO keywords: the main search phrase first, then related and long-tail phrases, comma separated.
//                      Stored in the recipe's `tagline` column (shown as Keywords on the card).
//   Tips               how to cook it well: technique, doneness cues, shortcuts. A "### Tips" block in `notes`.
//   Considerations     what to plan around: make ahead, storage and reheating, swaps, allergens, scaling. A "### Considerations" block.
//   Instagram Caption  a ready-to-post caption, no hashtags in it. A "### Instagram Caption" block.
//   Hashtags           20 hashtags to use with the post. A "### Hashtags" block, one line.
// Older recipes used one combined "Tips & Considerations" block. It still shows, but does not count as either part.

export const REQUIRED_SECTIONS = ['Keywords', 'Tips', 'Considerations', 'Instagram Caption', 'Hashtags'] as const
export type RequiredSection = (typeof REQUIRED_SECTIONS)[number]
export const HASHTAG_COUNT = 20

export interface NoteSection { header: string; body: string }
export interface RecipeSectionFields {
  why?: string | null; tips?: string | null; considerations?: string | null; instagram_caption?: string | null; hashtags?: string | null
  nutrition?: string | null; seo_heading?: string | null; seo_excerpt?: string | null
}

const ORDER: [keyof RecipeSectionFields, string][] = [
  ['why', "Why You'll Love It"], ['tips', 'Tips'], ['considerations', 'Considerations'],
  ['instagram_caption', 'Instagram Caption'], ['hashtags', 'Hashtags'],
  ['nutrition', 'Nutrition'], ['seo_heading', 'SEO Heading'], ['seo_excerpt', 'SEO Excerpt'],
]

/** The notes text for a recipe, sections in the standard order, empty ones left out. */
export function buildRecipeNotes(f: RecipeSectionFields): string {
  return ORDER.map(([k, h]) => (String(f[k] ?? '').trim() ? `### ${h}\n${String(f[k]).trim()}` : null)).filter(Boolean).join('\n\n')
}

export function parseNotes(notes: string | null | undefined): NoteSection[] {
  return (notes ?? '').split(/(?=^### )/m).filter(Boolean).map(block => {
    const m = block.match(/^### (.+)\n/)
    return { header: m?.[1]?.trim() ?? 'Notes', body: block.replace(/^### .+\n?/, '').trim() }
  }).filter(s => s.body)
}

export function serializeNotes(sections: NoteSection[]): string {
  return sections.map(s => `### ${s.header}\n${s.body}`).join('\n\n')
}

export const hashtagsIn = (text: string | null | undefined): string[] => [...new Set((text ?? '').match(/#[\p{L}\p{N}_]+/gu) ?? [])]

/** Which of the five required parts a recipe still lacks. Hashtags count only when there are 20. */
export function missingSections(notes: string | null | undefined, keywords: string | null | undefined): RequiredSection[] {
  const secs = parseNotes(notes)
  const body = (h: string) => secs.find(x => x.header.toLowerCase() === h.toLowerCase())?.body ?? ''
  const out: RequiredSection[] = []
  if (!String(keywords ?? '').trim()) out.push('Keywords')
  if (!body('Tips')) out.push('Tips')
  if (!body('Considerations')) out.push('Considerations')
  if (!body('Instagram Caption')) out.push('Instagram Caption')
  if (hashtagsIn(body('Hashtags')).length < HASHTAG_COUNT) out.push('Hashtags')
  return out
}

/**
 * Adds the missing Tips, Considerations, Instagram Caption and Hashtags to a recipe's notes. A section that already has
 * text is never replaced (hashtags are replaced only when the existing set is short of 20). Once Tips and Considerations
 * are both in place the old combined "Tips & Considerations" block is dropped.
 */
export function withSections(notes: string | null | undefined, add: { tips?: string; considerations?: string; instagram_caption?: string; hashtags?: string; seo_heading?: string; seo_excerpt?: string }): string {
  let secs = parseNotes(notes)
  const has = (h: string) => secs.some(x => x.header.toLowerCase() === h.toLowerCase())
  const put = (h: string, v: string | undefined) => { if ((v ?? '').trim() && !has(h)) secs.push({ header: h, body: v!.trim() }) }
  put('Tips', add.tips)
  put('Considerations', add.considerations)
  put('Instagram Caption', add.instagram_caption)
  put('SEO Heading', add.seo_heading)
  put('SEO Excerpt', add.seo_excerpt)
  const existing = secs.find(x => x.header.toLowerCase() === 'hashtags')
  if (existing && hashtagsIn(existing.body).length < HASHTAG_COUNT && hashtagsIn(add.hashtags).length >= HASHTAG_COUNT) existing.body = add.hashtags!.trim()
  else put('Hashtags', add.hashtags)
  if (has('Tips') && has('Considerations')) secs = secs.filter(x => x.header.toLowerCase() !== 'tips & considerations')
  return serializeNotes(sortSections(secs))
}

function sortSections(secs: NoteSection[]): NoteSection[] {
  const rank = (h: string) => {
    const i = ORDER.findIndex(([, name]) => name.toLowerCase() === h.toLowerCase())
    return i === -1 ? 99 : i
  }
  return [...secs].sort((a, b) => rank(a.header) - rank(b.header))
}

/** The current text of one notes section ('' when absent). */
export function sectionBody(notes: string | null | undefined, header: string): string {
  return parseNotes(notes).find(x => x.header.toLowerCase() === header.toLowerCase())?.body ?? ''
}

/**
 * Replaces the SEO Heading and/or SEO Excerpt (adds them when absent). This is the one place existing text is overwritten,
 * and only for these two fields; it backs the agents' approved "replace" operation.
 */
export function withSeoReplaced(notes: string | null | undefined, set: { seo_heading?: string; seo_excerpt?: string }): string {
  const secs = parseNotes(notes)
  for (const [h, v] of [['SEO Heading', set.seo_heading], ['SEO Excerpt', set.seo_excerpt]] as const) {
    const text = (v ?? '').trim()
    if (!text) continue
    const at = secs.find(x => x.header.toLowerCase() === h.toLowerCase())
    if (at) at.body = text
    else secs.push({ header: h, body: text })
  }
  return serializeNotes(sortSections(secs))
}

// Site SEO (Kyle, 2026-12-07): the keywords go on the recipe's page on the site together with its page title (the SEO Heading)
// and meta description (the SEO Excerpt). On the site the keywords reach search engines through the RecipeKit tags
// (the Recipe schema's "keywords"), so they are copied as a tag list. These checks say whether the set is ready to paste.

export const keywordList = (keywords: string | null | undefined): string[] =>
  [...new Set(String(keywords ?? '').split(/[,\n]/).map(k => k.trim()).filter(Boolean))]

export interface SeoCheck { label: string; ok: boolean }

export function seoChecks(f: { title: string | null | undefined; excerpt: string | null | undefined; keywords: string | null | undefined }): SeoCheck[] {
  const kws = keywordList(f.keywords)
  const title = String(f.title ?? '').trim()
  const excerpt = String(f.excerpt ?? '').trim()
  const main = (kws[0] ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3)
  const has = (text: string) => main.length > 0 && main.every(w => text.toLowerCase().includes(w))
  return [
    { label: 'Main keyword (the first one) is in the page title', ok: has(title) },
    { label: 'Main keyword is in the meta description', ok: has(excerpt) },
    { label: 'Page title is 50 to 60 characters', ok: title.length >= 50 && title.length <= 60 },
    { label: 'Meta description is 140 to 160 characters', ok: excerpt.length >= 140 && excerpt.length <= 160 },
    { label: '8 to 12 keywords', ok: kws.length >= 8 && kws.length <= 12 },
  ]
}

/** Puts one keyword phrase first (the main keyword), keeping the rest in order. A phrase already in the list is moved, not duplicated. */
export function promoteKeyword(keywords: string | null | undefined, first: string): string {
  const lead = first.trim()
  const rest = keywordList(keywords).filter(k => k.toLowerCase() !== lead.toLowerCase())
  return [lead, ...rest].join(', ')
}
