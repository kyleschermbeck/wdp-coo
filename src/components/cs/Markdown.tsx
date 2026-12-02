import { Marked, type Tokens } from 'marked'

// Renders a C-Suite markdown document. Raw HTML inside a document is shown as text, never run,
// and only web, mail and in-page links become links.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const safeHref = (h: string) => /^(https?:|mailto:|#|\/)/i.test(h.trim())

const md = new Marked({
  gfm: true,
  async: false,
  renderer: {
    html(t: Tokens.HTML | Tokens.Tag) { return esc(t.text) },
    link(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, t: Tokens.Link) {
      const text = this.parser.parseInline(t.tokens)
      if (!safeHref(t.href)) return text
      const ext = /^https?:/i.test(t.href)
      return `<a href="${esc(t.href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`
    },
    image(t: Tokens.Image) { return esc(t.text || t.href) },
  },
})

export function Markdown({ source }: { source: string }) {
  const html = md.parse(source) as string
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />
}
