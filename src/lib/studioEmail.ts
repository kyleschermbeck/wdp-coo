// Studio email builder: the brand's Klaviyo email blocks as data, plus a renderer that turns a list of
// blocks into one email-safe HTML document. Colors, type and shapes come from the brand book and the
// saved blocks in email-blocks/ (600px wide, Cormorant Garamond italic headings, Jost body, 9px buttons).
// Nothing here sends anything. Pushing to Klaviyo only creates a draft template (see klaviyo.ts).

export const BRAND = {
  oatmilk: '#FBF0E3', cream: '#FAF9F6', ink: '#747474', black: '#0A0A0A', tomato: '#C14B3A',
  terracotta: '#C27A54', thyme: '#A0C66D', sage: '#9BAE9A', butter: '#F0D77A', citrus: '#FDDDA0', mushroom: '#D8D2C6',
}
const SERIF = `'Cormorant Garamond',Georgia,'Times New Roman',serif`
const SANS = `'Jost','Helvetica Neue',Helvetica,Arial,sans-serif`
const SITE = 'https://www.weeknightdinnerparty.com'

// The approved public giving claim (Kyle, 2026-12-23). The giving block can only say this.
export const GIVING_CLAIM = '$1 from every jar ordered directly at weeknightdinnerparty.com goes to a cause the customer chooses.'

export type BlockType =
  | 'announcement' | 'header' | 'hero' | 'text' | 'button' | 'productCard' | 'productGrid'
  | 'recipeCard' | 'giving' | 'divider' | 'footer' | 'banner' | 'photo' | 'signoff'

export interface EmailBlock {
  id: string
  type: BlockType
  // One loose bag of fields per block; each type uses the ones it needs.
  [field: string]: string
}

export interface FieldDef { key: string; label: string; kind: 'text' | 'textarea' | 'url' | 'color' | 'image'; hint?: string }
export interface BlockDef {
  type: BlockType
  label: string
  blurb: string
  fields: FieldDef[]
  defaults: Record<string, string>
}

const accentOptions = 'Oatmilk, Cream, Citrus, Butter, Thyme, Sage, Mushroom'

export const BLOCK_DEFS: BlockDef[] = [
  {
    type: 'banner', label: 'Campaign banner', blurb: 'The confetti title graphic. Adding it gives the whole email your campaign look.',
    fields: [
      { key: 'kicker', label: 'Small line above', kind: 'text' },
      { key: 'title', label: 'Big title', kind: 'text' },
      { key: 'bold', label: 'Word to make bold (optional)', kind: 'text' },
      { key: 'subtitle', label: 'Line below', kind: 'text' },
      { key: 'imageUrl', label: 'Use my own graphic instead (optional)', kind: 'image', hint: 'Paste a Canva export link to replace the drawn banner.' },
    ],
    defaults: { kicker: 'From our kitchen', title: 'Your title here', bold: '', subtitle: '', imageUrl: '' },
  },
  {
    type: 'photo', label: 'Photo', blurb: 'One large photo.',
    fields: [
      { key: 'imageUrl', label: 'Image URL', kind: 'image' },
      { key: 'imageAlt', label: 'Image description', kind: 'text' },
      { key: 'url', label: 'Link (optional)', kind: 'url' },
    ],
    defaults: { imageUrl: '', imageAlt: '', url: '' },
  },
  {
    type: 'signoff', label: 'Sign-off', blurb: 'The closing line in italic.',
    fields: [{ key: 'text', label: 'Text', kind: 'text' }],
    defaults: { text: 'Talk soon!' },
  },
  {
    type: 'announcement', label: 'Announcement bar', blurb: 'Thin black bar at the very top.',
    fields: [{ key: 'text', label: 'Text', kind: 'text' }],
    defaults: { text: 'Free shipping on orders +$75' },
  },
  {
    type: 'header', label: 'Logo header', blurb: 'The Weeknight wordmark.',
    fields: [{ key: 'logoUrl', label: 'Logo image URL (optional)', kind: 'url', hint: 'Leave empty to use the wordmark text.' }],
    defaults: { logoUrl: '' },
  },
  {
    type: 'hero', label: 'Hero', blurb: 'Big image, headline, one button.',
    fields: [
      { key: 'imageUrl', label: 'Image URL', kind: 'image' },
      { key: 'imageAlt', label: 'Image description', kind: 'text' },
      { key: 'eyebrow', label: 'Eyebrow', kind: 'text' },
      { key: 'headline', label: 'Headline', kind: 'text' },
      { key: 'body', label: 'Text', kind: 'textarea' },
      { key: 'buttonText', label: 'Button text', kind: 'text' },
      { key: 'buttonUrl', label: 'Button link', kind: 'url' },
    ],
    defaults: { imageUrl: '', imageAlt: '', eyebrow: 'From our kitchen', headline: 'Make a Sunday supper on a Tuesday', body: 'Pick a blend from your shelf and cook something that makes the evening matter.', buttonText: 'See the recipes', buttonUrl: `${SITE}/pages/recipes` },
  },
  {
    type: 'text', label: 'Text section', blurb: 'A heading and a few paragraphs.',
    fields: [
      { key: 'heading', label: 'Heading (optional)', kind: 'text' },
      { key: 'body', label: 'Text', kind: 'textarea', hint: 'Blank line between paragraphs. **bold** works.' },
      { key: 'bg', label: 'Background', kind: 'color', hint: accentOptions },
    ],
    defaults: { heading: '', body: 'Hi there,\n\nWrite your message here.', bg: 'Cream' },
  },
  {
    type: 'button', label: 'Button', blurb: 'A single call to action.',
    fields: [
      { key: 'text', label: 'Button text', kind: 'text' },
      { key: 'url', label: 'Link', kind: 'url' },
    ],
    defaults: { text: 'Shop the blends', url: `${SITE}/collections/spice-blends` },
  },
  {
    type: 'productCard', label: 'Product card', blurb: 'One blend with a photo and a line about it.',
    fields: [
      { key: 'imageUrl', label: 'Image URL', kind: 'image' },
      { key: 'name', label: 'Blend name', kind: 'text' },
      { key: 'descriptor', label: 'Flavor words', kind: 'text', hint: 'Word • Word • Word' },
      { key: 'blurb', label: 'One line', kind: 'text' },
      { key: 'url', label: 'Link', kind: 'url' },
    ],
    defaults: { imageUrl: '', name: 'House Seasoning', descriptor: 'Savory • Garlicky • Everyday', blurb: 'The one that goes on everything.', url: `${SITE}/products/house-seasoning` },
  },
  {
    type: 'productGrid', label: 'Product grid (2 across)', blurb: 'Two blends side by side. Stacks on phones.',
    fields: [
      { key: 'aImage', label: 'Left image URL', kind: 'image' },
      { key: 'aName', label: 'Left blend name', kind: 'text' },
      { key: 'aUrl', label: 'Left link', kind: 'url' },
      { key: 'bImage', label: 'Right image URL', kind: 'image' },
      { key: 'bName', label: 'Right blend name', kind: 'text' },
      { key: 'bUrl', label: 'Right link', kind: 'url' },
    ],
    defaults: { aImage: '', aName: 'Top of the Morning', aUrl: `${SITE}/collections/spice-blends`, bImage: '', bName: 'Make No Mis-Steak', bUrl: `${SITE}/collections/spice-blends` },
  },
  {
    type: 'recipeCard', label: 'Recipe card', blurb: 'A recipe photo, title and a View recipe link.',
    fields: [
      { key: 'imageUrl', label: 'Recipe photo URL', kind: 'image' },
      { key: 'label', label: 'Small label', kind: 'text' },
      { key: 'title', label: 'Recipe title', kind: 'text' },
      { key: 'url', label: 'Recipe link', kind: 'url' },
    ],
    defaults: { imageUrl: '', label: 'Newest recipe', title: 'The Easiest Pan-Seared Steak', url: `${SITE}/blogs/cookbook/the-easiest-pan-seared-steak` },
  },
  {
    type: 'giving', label: 'Giving note', blurb: 'The approved giving claim, locked to the approved wording.',
    fields: [{ key: 'heading', label: 'Heading', kind: 'text' }],
    defaults: { heading: 'The giving is real' },
  },
  {
    type: 'divider', label: 'Divider', blurb: 'A thin line between sections.',
    fields: [], defaults: {},
  },
  {
    type: 'footer', label: 'Footer', blurb: 'Required. Has the unsubscribe link and mailing address.',
    fields: [{ key: 'blurb', label: 'Line above the links', kind: 'text' }],
    defaults: { blurb: 'Join our community for recipes and exclusive offers.' },
  },
]

export function blockDef(type: BlockType): BlockDef {
  return BLOCK_DEFS.find(d => d.type === type) as BlockDef
}

let counter = 0
export function newBlock(type: BlockType): EmailBlock {
  counter += 1
  return { id: `b${Date.now().toString(36)}${counter}`, type, ...blockDef(type).defaults }
}

/** A sensible starting email: bar, header, hero, text, button, giving, footer. */
export function starterBlocks(): EmailBlock[] {
  return (['announcement', 'header', 'hero', 'text', 'button', 'giving', 'footer'] as BlockType[]).map(newBlock)
}

/** An email in the layout of the campaigns sent from Klaviyo. */
export function campaignStarter(): EmailBlock[] {
  const make = (type: BlockType, fields: Record<string, string> = {}): EmailBlock => ({ ...newBlock(type), ...fields })
  return [
    make('header'),
    make('banner'),
    make('photo'),
    make('text', { heading: 'Your headline goes here.', body: 'Hi there,\n\nWrite your message here.' }),
    make('button', { text: 'Shop the blends', url: `${SITE}/collections/spice-blends` }),
    make('productGrid', { aName: '', bName: '' }),
    make('text', { heading: '', body: 'Anything else you want to say.\n\nKyle' }),
    make('photo'),
    make('signoff'),
    make('footer', { blurb: '' }),
  ]
}

/** A campaign banner block switches the whole email to the campaign look. */
export const isCampaign = (blocks: EmailBlock[]) => blocks.some(b => b.type === 'banner')

/** Changes when the drawn banner would change, so an uploaded copy is only reused while it still matches. */
export const bannerKey = (b: EmailBlock) => JSON.stringify([b.kicker, b.title, b.bold, b.subtitle])

// ─── Rendering ───────────────────────────────────────────────────────────────────

export function esc(s: string): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Safe link: only http(s), mailto, or a Klaviyo tag. Anything else becomes a plain site link.
function href(u: string): string {
  const v = String(u ?? '').trim()
  if (/^(https?:\/\/|mailto:)/i.test(v) || /^\{[{%]/.test(v)) return esc(v)
  return SITE
}

function paragraphs(text: string): string {
  return esc(text)
    .split(/\n{2,}/)
    .map(p => p.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>'))
    .map(p => `<p style="margin:0 0 16px 0;">${p}</p>`)
    .join('')
}

function bgColor(name: string): string {
  const k = String(name ?? '').trim().toLowerCase()
  const map: Record<string, string> = { oatmilk: BRAND.oatmilk, cream: BRAND.cream, citrus: BRAND.citrus, butter: BRAND.butter, thyme: BRAND.thyme, sage: BRAND.sage, mushroom: BRAND.mushroom, white: '#FFFFFF' }
  if (map[k]) return map[k]
  return /^#[0-9a-f]{6}$/i.test(String(name).trim()) ? String(name).trim() : BRAND.cream
}

function image(url: string, alt: string, width: number, radius = 12): string {
  if (!String(url ?? '').trim()) {
    // Placeholder so the preview shows where the picture goes. Warned about by brandCheck; never silently sent.
    return `<div style="width:100%;max-width:${width}px;height:${Math.round(width * 0.62)}px;background:#E9E1D3;border-radius:${radius}px;color:#9A8F7C;font-family:${SANS};font-size:12px;line-height:${Math.round(width * 0.62)}px;text-align:center;letter-spacing:1px;text-transform:uppercase;">Add an image URL</div>`
  }
  return `<img src="${esc(url)}" width="${width}" alt="${esc(alt)}" style="display:block;width:100%;max-width:${width}px;height:auto;border-radius:${radius}px;border:0;">`
}

function button(text: string, url: string): string {
  return `<a href="${href(url)}" style="display:inline-block;font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:1.2px;line-height:1;color:${BRAND.cream};text-decoration:none;text-transform:uppercase;background-color:${BRAND.black};border-radius:9px;padding:16px 30px;">${esc(text)}</a>`
}

function wrap(bg: string, maxWidth: number, inner: string, pad = '36px 20px'): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${bg};">
  <tr><td align="center" style="padding:${pad};">
    <!--[if mso]><table role="presentation" width="${maxWidth}" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${maxWidth}px;margin:0 auto;">
      ${inner}
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr>
</table>`
}

export function renderBlock(b: EmailBlock): string {
  switch (b.type) {
    case 'announcement':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${BRAND.black};"><tr><td align="center" style="padding:11px 24px;font-family:${SANS};font-size:12px;font-weight:600;letter-spacing:1.4px;line-height:16px;color:${BRAND.cream};text-transform:uppercase;">${esc(b.text)}</td></tr></table>`
    case 'header': {
      const logo = String(b.logoUrl ?? '').trim()
      const mark = logo
        ? `<a href="${SITE}"><img src="${esc(logo)}" width="180" alt="Weeknight Dinner Party" style="display:block;border:0;"></a>`
        : `<a href="${SITE}" style="text-decoration:none;"><span style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:30px;line-height:1;color:${BRAND.black};letter-spacing:.5px;">Weeknight</span></a><div style="font-family:${SANS};font-size:10px;font-weight:600;letter-spacing:3px;line-height:14px;color:${BRAND.ink};text-transform:uppercase;padding-top:6px;">Dinner Party</div>`
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${BRAND.oatmilk};"><tr><td align="center" style="padding:26px 24px;">${mark}</td></tr></table>`
    }
    case 'hero':
      return wrap(BRAND.oatmilk, 560, `
      <tr><td style="padding:0 0 22px 0;">${image(b.imageUrl, b.imageAlt, 560)}</td></tr>
      ${b.eyebrow ? `<tr><td align="center" style="font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:1.5px;line-height:14px;color:${BRAND.terracotta};text-transform:uppercase;padding-bottom:10px;">${esc(b.eyebrow)}</td></tr>` : ''}
      <tr><td align="center" style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:38px;line-height:42px;color:${BRAND.black};padding:0 8px 14px 8px;">${esc(b.headline)}</td></tr>
      ${b.body ? `<tr><td align="center" style="font-family:${SANS};font-size:16px;line-height:25px;color:${BRAND.ink};padding:0 16px 24px 16px;">${esc(b.body)}</td></tr>` : ''}
      ${b.buttonText ? `<tr><td align="center">${button(b.buttonText, b.buttonUrl)}</td></tr>` : ''}`, '16px 20px 44px 20px')
    case 'text':
      return wrap(bgColor(b.bg), 520, `
      ${b.heading ? `<tr><td style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:30px;line-height:35px;color:${BRAND.black};padding:0 0 16px 0;">${esc(b.heading)}</td></tr>` : ''}
      <tr><td style="font-family:${SANS};font-size:16px;line-height:26px;color:${BRAND.ink};">${paragraphs(b.body)}</td></tr>`, '36px 24px 24px 24px')
    case 'button':
      return wrap(BRAND.cream, 520, `<tr><td align="center">${button(b.text, b.url)}</td></tr>`, '8px 20px 40px 20px')
    case 'productCard':
      return wrap(BRAND.cream, 400, `
      <tr><td style="padding:0 0 16px 0;"><a href="${href(b.url)}">${image(b.imageUrl, b.name, 400)}</a></td></tr>
      <tr><td align="center" style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:28px;line-height:32px;color:${BRAND.black};padding-bottom:6px;">${esc(b.name)}</td></tr>
      ${b.descriptor ? `<tr><td align="center" style="font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:1.2px;line-height:16px;color:${BRAND.ink};text-transform:uppercase;padding-bottom:10px;">${esc(b.descriptor)}</td></tr>` : ''}
      ${b.blurb ? `<tr><td align="center" style="font-family:${SANS};font-size:15px;line-height:23px;color:${BRAND.ink};padding-bottom:18px;">${esc(b.blurb)}</td></tr>` : ''}
      <tr><td align="center">${button('Shop now', b.url)}</td></tr>`)
    case 'productGrid': {
      const cell = (img: string, name: string, url: string) => `
        <td class="wdp-col" width="50%" valign="top" style="padding:0 8px 16px 8px;" align="center">
          <a href="${href(url)}">${image(img, name, 264)}</a>
          <div style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:22px;line-height:26px;color:${BRAND.black};padding-top:12px;">${esc(name)}</div>
          <div style="padding-top:10px;"><a href="${href(url)}" style="font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:1.5px;color:${BRAND.black};text-decoration:none;text-transform:uppercase;border-bottom:2px solid ${BRAND.black};padding-bottom:3px;">Shop</a></div>
        </td>`
      return wrap(BRAND.cream, 560, `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cell(b.aImage, b.aName, b.aUrl)}${cell(b.bImage, b.bName, b.bUrl)}</tr></table></td></tr>`)
    }
    case 'recipeCard':
      return wrap(BRAND.cream, 480, `
      <tr><td style="padding:0 0 18px 0;"><a href="${href(b.url)}">${image(b.imageUrl, b.title, 480)}</a></td></tr>
      ${b.label ? `<tr><td align="center" style="font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:1.5px;line-height:14px;color:${BRAND.terracotta};text-transform:uppercase;padding-bottom:8px;">${esc(b.label)}</td></tr>` : ''}
      <tr><td align="center" style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:26px;line-height:31px;color:${BRAND.black};padding:0 12px 16px 12px;">${esc(b.title)}</td></tr>
      <tr><td align="center"><a href="${href(b.url)}" style="font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:1.5px;line-height:1;color:${BRAND.black};text-decoration:none;text-transform:uppercase;border-bottom:2px solid ${BRAND.black};padding-bottom:4px;">View recipe</a></td></tr>`)
    case 'giving':
      return wrap(BRAND.thyme, 480, `
      <tr><td align="center" style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:28px;line-height:32px;color:${BRAND.black};padding-bottom:10px;">${esc(b.heading)}</td></tr>
      <tr><td align="center" style="font-family:${SANS};font-size:15px;line-height:24px;color:${BRAND.black};">${esc(GIVING_CLAIM)}</td></tr>`, '32px 24px')
    case 'divider':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${BRAND.cream};"><tr><td align="center" style="padding:8px 24px;"><div style="max-width:520px;border-top:1px solid ${BRAND.mushroom};font-size:0;line-height:0;">&nbsp;</div></td></tr></table>`
    case 'footer':
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${BRAND.citrus};"><tr><td align="center" style="padding:44px 20px 40px 20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;">
      <tr><td align="center" style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:24px;line-height:1;color:${BRAND.black};padding-bottom:8px;">Weeknight Dinner Party</td></tr>
      <tr><td align="center" style="font-family:${SANS};font-size:13px;line-height:20px;color:${BRAND.ink};padding-bottom:20px;">${esc(b.blurb)}</td></tr>
      <tr><td align="center" style="font-family:${SANS};font-size:12px;font-weight:600;letter-spacing:.8px;line-height:28px;color:${BRAND.black};text-transform:uppercase;padding-bottom:20px;">
        <a href="${SITE}/collections/spice-blends" style="color:${BRAND.black};text-decoration:none;">Spices</a> &nbsp;&nbsp;
        <a href="${SITE}/collections/bundles" style="color:${BRAND.black};text-decoration:none;">Bundles</a> &nbsp;&nbsp;
        <a href="${SITE}/pages/recipes" style="color:${BRAND.black};text-decoration:none;">Recipes</a> &nbsp;&nbsp;
        <a href="${SITE}/pages/our-story" style="color:${BRAND.black};text-decoration:none;">Our Story</a> &nbsp;&nbsp;
        <a href="${SITE}/pages/contact" style="color:${BRAND.black};text-decoration:none;">Contact</a>
      </td></tr>
      <tr><td align="center" style="border-top:1px solid #E7C98A;padding-top:18px;font-family:${SANS};font-size:11px;line-height:18px;color:#8A7A5C;">
        {{ organization.name }}<br>
        {{ organization.street_address }}, {{ organization.city }}, {{ organization.region }} {{ organization.zip }}<br><br>
        You&rsquo;re receiving this because you signed up at weeknightdinnerparty.com.<br>
        <a href="{% unsubscribe %}" style="color:#8A7A5C;text-decoration:underline;">Unsubscribe</a> &nbsp;&bull;&nbsp;
        <a href="{% manage_preferences %}" style="color:#8A7A5C;text-decoration:underline;">Manage preferences</a><br><br>
        &copy; 2026 Weeknight Dinner Party
      </td></tr>
    </table>
  </td></tr></table>`
    default:
      return ''
  }
}

// ─── Campaign look ────────────────────────────────────────────────────────────
// Colors, sizes and images are taken from the "From our House to Yours" campaign as it was sent.

const KLAVIYO_IMG = 'https://cdn.klaviyomail.com/company/VJHmqh/images'
const CAMPAIGN = {
  page: '#F9F2F2', card: '#FBF0E3', ink: '#111111', lime: '#C9FF3F', sage: '#B2C489',
  stripe: `${KLAVIYO_IMG}/ee74e583-db81-464d-b419-52c5c0ca32f7.png`,
  logo: `${KLAVIYO_IMG}/634a8f9c-03cf-4998-ab53-5b691223596e.png`,
  icons: 'https://cdn.klaviyomail.com/assets/email/buttons/black',
}
const JOST = `'Jost',Helvetica,Arial,sans-serif`

function row(inner: string, pad: string, cell = ''): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" ${cell} style="padding:${pad};">${inner}</td></tr></table>`
}

// An area Kyle can also edit in Klaviyo's drag-and-drop editor.
function region(html: string, pad: string, bg: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="wdp-pad" data-klaviyo-region="true" data-klaviyo-region-width-pixels="600" style="background-color:${bg};padding:${pad};text-align:left;"><div class="klaviyo-block klaviyo-text-block">${html}</div></td></tr></table>`
}

function picture(url: string, alt: string, width: number, radius = 0, link = ''): string {
  const img = image(url, alt, width, radius)
  return String(link ?? '').trim() ? `<a href="${href(link)}">${img}</a>` : img
}

function renderCampaignBlock(b: EmailBlock, bannerSrc: string): string {
  switch (b.type) {
    case 'header': {
      const logo = String(b.logoUrl ?? '').trim() || CAMPAIGN.logo
      return row(`<a href="${SITE}"><img src="${esc(logo)}" width="107" alt="Weeknight Dinner Party" style="display:block;border:0;width:107px;"></a>`, '20px 24px 8px 24px')
    }
    case 'banner': {
      const own = String(b.imageUrl ?? '').trim()
      const src = own || bannerSrc || (b.bannerKey === bannerKey(b) ? String(b.bannerUrl ?? '') : '')
      const alt = [b.title, b.subtitle].filter(Boolean).join('. ')
      if (src) return row(`<img src="${esc(src)}" width="600" alt="${esc(alt)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;">`, '0')
      const serif = `font-family:'Instrument Serif',${SERIF};font-style:italic;text-transform:uppercase;color:#081B30;`
      return row(`<div style="${serif}font-size:18px;letter-spacing:2px;">${esc(b.kicker)}</div><div class="wdp-h1" style="${serif}font-size:52px;line-height:1.05;padding:8px 0;">${esc(b.title)}</div><div style="font-family:${JOST};font-weight:700;font-size:15px;color:#081B30;">${esc(b.subtitle)}</div>`, '22px 24px')
    }
    case 'photo':
      return row(picture(b.imageUrl, b.imageAlt, 520, 0, b.url), '20px 40px')
    case 'text': {
      const p = `font-family:${JOST};font-weight:300;font-size:16px;line-height:1.75;color:${CAMPAIGN.ink};margin:0 0 20px 0;`
      const head = b.heading ? `<h1 class="wdp-h1" style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:64px;line-height:0.95;letter-spacing:-2px;color:${CAMPAIGN.ink};margin:0 0 32px 0;">${esc(b.heading)}</h1>` : ''
      const body = esc(b.body).split(/\n{2,}/)
        .map(t => `<p style="${p}">${t.replace(/\*\*(.+?)\*\*/g, '<strong style="font-weight:600;">$1</strong>').replace(/\n/g, '<br>')}</p>`)
        .join('')
      const custom = String(b.bg ?? '').trim().toLowerCase()
      return region(head + body, '30px 64px 20px 64px', !custom || custom === 'cream' ? CAMPAIGN.card : bgColor(b.bg))
    }
    case 'button': {
      const line = `<div style="border-top:2px solid ${CAMPAIGN.sage};font-size:1px;line-height:1px;">&nbsp;</div>`
      const btn = `<a href="${href(b.url)}" style="display:inline-block;background-color:${CAMPAIGN.lime};border-radius:9px;color:#1B1B1A;font-family:${JOST};font-size:12px;font-weight:700;line-height:1;text-transform:uppercase;text-decoration:none;padding:15px 34px;">${esc(b.text)}</a>`
      return row(line, '10px 30px') + row(btn, '9px 18px') + row(line, '10px 30px')
    }
    case 'productGrid': {
      const cell = (img: string, name: string, url: string) =>
        `<td class="wdp-col" width="50%" valign="top" align="center" style="padding:6px 9px;">${picture(img, name || 'Weeknight blend', 264, 12, url)}${name ? `<div style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:22px;color:${CAMPAIGN.ink};padding-top:10px;">${esc(name)}</div>` : ''}</td>`
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cell(b.aImage, b.aName, b.aUrl)}${cell(b.bImage, b.bName, b.bUrl)}</tr></table>`, '8px 16px')
    }
    case 'signoff':
      return region(`<p style="font-family:${SERIF};font-style:italic;font-weight:700;font-size:30px;line-height:1.3;color:${CAMPAIGN.ink};text-align:center;margin:0;">${esc(b.text)}</p>`, '10px 24px', CAMPAIGN.card)
    case 'footer': {
      const icon = (file: string, alt: string, url: string) => `<a href="${url}" style="display:inline-block;padding:0 6px;"><img src="${CAMPAIGN.icons}/${file}" width="32" alt="${alt}" style="width:32px;border:0;"></a>`
      return row(icon('instagram_96.png', 'Instagram', 'http://www.instagram.com/weeknightdinnerparty') + icon('email_96.png', 'Email', 'mailto:hello@weeknightdinnerparty.com'), '12px 18px') +
        row(`<div style="font-family:${JOST};font-size:12px;line-height:20px;color:${CAMPAIGN.ink};">${b.blurb ? `${esc(b.blurb)}<br>` : ''}No longer want to receive these emails? <a href="{% unsubscribe %}" style="color:#0000EE;">Unsubscribe</a>.<br>{{ organization.name }} &middot; {{ organization.full_address }}</div>`, '6px 24px 16px 24px')
    }
    default:
      return renderBlock(b)
  }
}

function campaignBody(blocks: EmailBlock[], bannerSrc: Record<string, string>): string {
  const stripe = `<img src="${CAMPAIGN.stripe}" width="600" alt="" style="display:block;width:100%;max-width:600px;height:auto;border:0;">`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${CAMPAIGN.page};"><tr><td align="center">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0 auto;background-color:${CAMPAIGN.card};"><tr><td>
${stripe}
<div style="border-top:3px solid #FFFFFF;font-size:1px;line-height:1px;">&nbsp;</div>
${blocks.map(b => renderCampaignBlock(b, bannerSrc[b.id] ?? '')).join('\n')}
${stripe}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>`
}

// Pushed templates cannot be edited section by section in Klaviyo, so a text section can also be copied on its own
// and pasted into a block of a drag-and-drop campaign. Same classes as the text block on past campaigns.
const SECTION_STYLE = (bg: string) => `<style>
.container{max-width:640px;margin:0 auto;padding:30px 64px 40px;background:${bg};box-sizing:border-box;color:#111111;text-align:left}
.headline{font-family:'Cormorant Garamond',Georgia,serif;font-style:italic;font-weight:700;font-size:64px;line-height:0.95;letter-spacing:-2px;margin:0 0 32px}
.body{font-family:'Jost',sans-serif;font-weight:300;font-size:16px;line-height:1.75;max-width:460px;margin:0 0 20px}
.body strong{font-weight:600}
@media only screen and (max-width:600px){
  .container{padding:10px 40px 28px !important}
  .headline{font-size:40px !important;letter-spacing:-1px !important;margin-bottom:20px !important}
  .body{font-size:15px !important;line-height:1.65 !important}
}
</style>`

export function sectionHtml(b: EmailBlock): string {
  const custom = String(b.bg ?? '').trim().toLowerCase()
  const head = String(b.heading ?? '').trim() ? `<h1 class="headline">${esc(b.heading)}</h1>\n` : ''
  const body = String(b.body ?? '').split(/\n{2,}/).filter(t => t.trim())
    .map(t => `<p class="body">${esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')}</p>`)
    .join('\n')
  return `${SECTION_STYLE(!custom || custom === 'cream' ? CAMPAIGN.card : bgColor(b.bg))}\n<div class="container">\n${head}${body}\n</div>\n`
}

export interface EmailMeta { subject: string; preheader: string }

/** The whole email as one HTML document. Klaviyo fills the {{ }} and {% %} tags when it sends. */
export function renderEmail(blocks: EmailBlock[], meta: EmailMeta, opts: { forPreview?: boolean; bannerSrc?: Record<string, string> } = {}): string {
  const pre = meta.preheader.trim()
  const campaign = isCampaign(blocks)
  const page = campaign ? CAMPAIGN.page : BRAND.oatmilk
  let body = campaign ? campaignBody(blocks, opts.bannerSrc ?? {}) : blocks.map(renderBlock).join('\n')
  if (opts.forPreview) {
    // Klaviyo tags do not exist outside Klaviyo, so the preview shows plain stand-ins.
    body = body
      .replace(/\{\{\s*organization\.name\s*\}\}/g, 'Weeknight Dinner Party')
      .replace(/\{\{\s*organization\.street_address\s*\}\}, \{\{\s*organization\.city\s*\}\}, \{\{\s*organization\.region\s*\}\} \{\{\s*organization\.zip\s*\}\}/g, '(your mailing address)')
      .replace(/\{\{\s*organization\.full_address\s*\}\}/g, '(your mailing address)')
      .replace(/\{%\s*unsubscribe\s*%\}/g, '#').replace(/\{%\s*manage_preferences\s*%\}/g, '#')
  }
  return `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${esc(meta.subject || 'Weeknight Dinner Party')}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600;1,700&family=Jost:wght@300;400;500;600;700&family=Instrument+Serif:ital@1&display=swap');
  body, table, td, a { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table, td { mso-table-lspace:0pt; mso-table-rspace:0pt; }
  img { -ms-interpolation-mode:bicubic; border:0; height:auto; line-height:100%; outline:none; text-decoration:none; }
  table { border-collapse:collapse !important; }
  body { margin:0 !important; padding:0 !important; width:100% !important; background-color:${page}; }
  @media screen and (max-width:520px) { .wdp-col { display:block !important; width:100% !important; } .wdp-h1 { font-size:40px !important; letter-spacing:-1px !important; } .wdp-pad { padding-left:32px !important; padding-right:32px !important; } }
</style>
</head>
<body style="margin:0;padding:0;background-color:${page};">
${pre ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${BRAND.oatmilk};">${esc(pre)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>` : ''}
${body}
</body>
</html>`
}

/** Plain-text version for the template (Klaviyo shows it to clients that cannot display HTML). */
export function renderText(blocks: EmailBlock[], meta: EmailMeta): string {
  const lines: string[] = []
  if (meta.preheader) lines.push(meta.preheader, '')
  for (const b of blocks) {
    switch (b.type) {
      case 'hero': lines.push(b.headline, b.body, b.buttonText ? `${b.buttonText}: ${b.buttonUrl}` : '', ''); break
      case 'text': lines.push(b.heading, b.body.replace(/\*\*/g, ''), ''); break
      case 'button': lines.push(`${b.text}: ${b.url}`, ''); break
      case 'productCard': lines.push(b.name, b.descriptor, b.blurb, b.url, ''); break
      case 'productGrid': lines.push(`${b.aName}: ${b.aUrl}`, `${b.bName}: ${b.bUrl}`, ''); break
      case 'recipeCard': lines.push(b.title, b.url, ''); break
      case 'giving': lines.push(b.heading, GIVING_CLAIM, ''); break
      case 'announcement': lines.push(b.text, ''); break
      case 'banner': lines.push(b.title, b.subtitle, ''); break
      case 'signoff': lines.push(b.text, ''); break
      case 'footer': lines.push('Weeknight Dinner Party', '{{ organization.name }}', '{% unsubscribe %}'); break
    }
  }
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim()
}

// ─── Brand check ───────────────────────────────────────────────────────────────────
// A short checklist from the brand book's Never list and the sending rules. Warnings, not blocks.

export interface BrandIssue { level: 'fix' | 'note'; text: string }

export function brandCheck(blocks: EmailBlock[], meta: EmailMeta): BrandIssue[] {
  const issues: BrandIssue[] = []
  const all = [meta.subject, meta.preheader, ...blocks.flatMap(b => Object.entries(b).filter(([k]) => k !== 'id' && k !== 'type').map(([, v]) => v))].join('\n')
  const lower = all.toLowerCase()

  if (!meta.subject.trim()) issues.push({ level: 'fix', text: 'Add a subject line.' })
  if (!blocks.some(b => b.type === 'footer')) issues.push({ level: 'fix', text: 'Add the footer block. It carries the unsubscribe link and mailing address that Klaviyo requires.' })
  if (/every jar sold/.test(lower)) issues.push({ level: 'fix', text: 'Says "every jar sold". Use the approved line: $1 from every jar ordered directly at weeknightdinnerparty.com goes to a cause the customer chooses.' })
  if (/hey loves/.test(lower)) issues.push({ level: 'fix', text: 'Uses "Hey loves!". That greeting is on the never list.' })
  if (/(wholesale|shops?|faire)[^.]{0,80}(¢|cents|\$\s?0?\.\d\d|\bper jar\b)|(¢|cents)[^.]{0,80}wholesale/.test(lower)) issues.push({ level: 'fix', text: 'Looks like a wholesale giving amount. Wholesale amounts are never stated publicly. Use: a portion of every wholesale order goes to causes that fight hunger and champion food access.' })
  if (/—/.test(all)) issues.push({ level: 'note', text: 'Has em dashes. Kyle prefers them kept to a minimum.' })
  const emojis = all.match(/\p{Extended_Pictographic}/gu) ?? []
  if (emojis.length > 1) issues.push({ level: 'fix', text: `Has ${emojis.length} emoji. The brand uses one at most.` })
  if (blocks.some(b => b.type === 'banner' && !b.imageUrl?.trim() && !b.title?.trim())) issues.push({ level: 'fix', text: 'Give the campaign banner a title.' })
  if (/your (title|headline)( goes)? here|write your message here|anything else you want to say/.test(lower)) issues.push({ level: 'fix', text: 'Some starter text is still in the email.' })
  const missingImg = blocks.filter(b => ['hero', 'productCard', 'recipeCard', 'photo'].includes(b.type) && !String(b.imageUrl ?? '').trim()).length
    + blocks.filter(b => b.type === 'productGrid').reduce((n, b) => n + (b.aImage?.trim() ? 0 : 1) + (b.bImage?.trim() ? 0 : 1), 0)
  if (missingImg) issues.push({ level: 'fix', text: `${missingImg} ${missingImg === 1 ? 'image still needs' : 'images still need'} a URL. Upload to Klaviyo's image library or the site's Files, then paste the link.` })
  const placeholderLinks = blocks.some(b => Object.values(b).some(v => /RECIPE-HANDLE|PASTE_|IMG_URL/.test(String(v))))
  if (placeholderLinks) issues.push({ level: 'fix', text: 'A link or image still has placeholder text.' })
  const heroNoAlt = blocks.some(b => b.type === 'hero' && String(b.imageUrl ?? '').trim() && !String(b.imageAlt ?? '').trim())
  if (heroNoAlt) issues.push({ level: 'note', text: 'The hero image has no description (alt text).' })
  if (!meta.preheader.trim()) issues.push({ level: 'note', text: 'No preview text. It is the grey line people see next to the subject.' })
  return issues
}
