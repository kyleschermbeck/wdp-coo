// How links in a suggested message read once pasted into an email (Kyle, 2026-12-29).
// The saved message keeps plain web addresses, which is what Instagram and Faire need. Emails are shown and copied with words linked.
// Kyle can also pick his own words: [order on Faire](https://...).

const LINKED = String.raw`\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)`
const URL = String.raw`https?:\/\/[^\s<>()\[\]]*[^\s<>()\[\].,;:!?'"]`

export const LINKED_RE = new RegExp(LINKED, 'g')
export const urlsIn = (t: string) => [...new Set(t.match(new RegExp(URL, 'g')) ?? [])]
/** Plain text: linked words are written out as "words (address)". */
export const toPlain = (t: string) => t.replace(LINKED_RE, '$1 ($2)')

/** Words to show for an address that has no words of its own in the sentence. */
const LABELS: [RegExp, string][] = [
  [/faire\.com\/my-reviews\//, 'leave a review here'],
  [/faire\.com\/direct\/weeknightdinnerparty\/?$/, 'our Faire page'],
  [/weeknightdinnerparty\.com\/collections\/spice-blends\/?$/, 'our spice blends page'],
  [/\/\/(www\.)?weeknightdinnerparty\.com\/?$/, 'weeknightdinnerparty.com'],
]
// 1: words already linked. 2 and 3: a phrase that leads into an address ("order through Faire here: …"). 4: an address on its own.
const AUTO_RE = new RegExp(
  `(\\[[^\\]\\n]+\\]\\(https?:\\/\\/[^\\s()]+\\))|((?:(?:order(?: wholesale)? )?(?:through|on) Faire )?\\bhere|\\bmy Faire page|\\bmy site):? (${URL})|(${URL})`,
  'g',
)

const NAME = 'Weeknight Dinner Party'
const SITE = 'https://www.weeknightdinnerparty.com'

/** The first mention of our name links to the site (Kyle, 2026-12-29), so emails need no address at the end. */
function linkName(t: string) {
  const parts = t.split(/(\[[^\]\n]+\]\(https?:\/\/[^\s()]+\))/)  // odd entries are words already linked
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].includes(NAME)) continue
    if (i % 2 === 0) parts[i] = parts[i].replace(NAME, `[${NAME}](${SITE})`)
    break
  }
  return parts.join('')
}

/** Puts our name and our own addresses behind words. Other addresses are left as they are. */
export function autoLink(t: string) {
  return linkName(t.replace(AUTO_RE, (all: string, linked?: string, phrase?: string, after?: string, bare?: string) => {
    if (linked) return linked
    if (phrase && after) return `[${phrase}](${after})`
    const label = LABELS.find(([re]) => re.test(bare!))?.[1]
    return label ? `[${label}](${bare})` : all
  }))
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The email as HTML with real hyperlinks, so pasting into Gmail keeps them. */
export function toEmailHtml(t: string) {
  const source = autoLink(t)
  let out = '', last = 0
  for (const m of Array.from(source.matchAll(new RegExp(`${LINKED}|(${URL})`, 'g')))) {
    const href = m[2] ?? m[3]
    out += `${esc(source.slice(last, m.index))}<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(m[1] ?? href)}</a>`
    last = (m.index ?? 0) + m[0].length
  }
  return (out + esc(source.slice(last))).replace(/\n/g, '<br>')
}
