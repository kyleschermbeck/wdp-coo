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
export function withSections(notes: string | null | undefined, add: { tips?: string; considerations?: string; instagram_caption?: string; hashtags?: string }): string {
  let secs = parseNotes(notes)
  const has = (h: string) => secs.some(x => x.header.toLowerCase() === h.toLowerCase())
  const put = (h: string, v: string | undefined) => { if ((v ?? '').trim() && !has(h)) secs.push({ header: h, body: v!.trim() }) }
  put('Tips', add.tips)
  put('Considerations', add.considerations)
  put('Instagram Caption', add.instagram_caption)
  const existing = secs.find(x => x.header.toLowerCase() === 'hashtags')
  if (existing && hashtagsIn(existing.body).length < HASHTAG_COUNT && hashtagsIn(add.hashtags).length >= HASHTAG_COUNT) existing.body = add.hashtags!.trim()
  else put('Hashtags', add.hashtags)
  if (has('Tips') && has('Considerations')) secs = secs.filter(x => x.header.toLowerCase() !== 'tips & considerations')
  const rank = (h: string) => {
    const i = ORDER.findIndex(([, name]) => name.toLowerCase() === h.toLowerCase())
    return i === -1 ? 99 : i
  }
  return serializeNotes([...secs].sort((a, b) => rank(a.header) - rank(b.header)))
}
