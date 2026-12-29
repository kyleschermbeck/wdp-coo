import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { ConditionalShell } from '@/components/layout/ConditionalShell'

// The font files are in ./fonts, so building never depends on reaching Google (see fonts/README.md).
const cormorant = localFont({
  src: [
    { path: './fonts/cormorant-garamond.woff2', weight: '400 700', style: 'normal' },
    { path: './fonts/cormorant-garamond-italic.woff2', weight: '400 700', style: 'italic' },
  ],
  variable: '--font-display',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
})

const jost = localFont({
  src: [{ path: './fonts/jost.woff2', weight: '400 800', style: 'normal' }],
  variable: '--font-body',
  display: 'swap',
})

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export const metadata: Metadata = {
  title: 'WDP — Command Center',
  description: 'Weeknight Dinner Party Agentic COO',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full ${cormorant.variable} ${jost.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply saved appearance settings before first paint — avoids theme flash */}
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            var el = document.documentElement;
            var zoomMap = { sm:'0.88', md:'1', lg:'1.12' };
            var sz = localStorage.getItem('wdp_font_size');
            if (sz && zoomMap[sz]) el.style.zoom = zoomMap[sz];
            var theme = localStorage.getItem('wdp_theme');
            if (theme) el.setAttribute('data-theme', theme);
            var accent = localStorage.getItem('wdp_accent');
            if (accent) el.setAttribute('data-accent', accent);
          } catch(e) {}
        `}} />
      </head>
      <body className="h-full flex" style={{ fontFamily: 'var(--font-body), system-ui, sans-serif', background: 'var(--wdp-ground, #FAF9F6)', color: 'var(--wdp-ink, #2C2C2C)' }}>
        <ConditionalShell>{children}</ConditionalShell>
      </body>
    </html>
  )
}
