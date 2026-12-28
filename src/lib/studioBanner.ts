// Draws the campaign banner (confetti, small italic line, big italic title) as a PNG in the browser. It matches the
// title graphic used on the campaigns sent from Klaviyo. Mail apps do not load web fonts, so it has to be an image.

const FONTS = 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Bricolage+Grotesque:wght@700&display=swap'

let fonts: Promise<unknown> | null = null
function loadFonts() {
  fonts ??= new Promise<void>(resolve => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = FONTS
    link.onload = link.onerror = () => resolve()
    document.head.appendChild(link)
  }).then(() => Promise.all(['italic 130px "Instrument Serif"', '700 38px "Bricolage Grotesque"'].map(f => document.fonts.load(f))))
  return fonts
}

// x, y, width, height, angle, color
const ORANGE = '#EE7555', MINT = '#98E4A8', GREEN = '#2F5A2A', PINK = '#E9BDAB'
const CONFETTI: [number, number, number, number, number, string][] = [
  [195, 8, 70, 50, 35, ORANGE], [390, 5, 28, 22, 20, MINT], [215, 160, 48, 66, 30, GREEN], [405, 135, 58, 48, -8, MINT],
  [775, 58, 76, 46, 18, ORANGE], [1310, 175, 66, 54, -30, ORANGE], [1340, 330, 58, 46, 8, PINK], [110, 405, 64, 50, 28, PINK],
  [400, 390, 104, 54, 14, ORANGE], [755, 420, 50, 74, 16, PINK], [880, 345, 50, 48, 4, PINK], [935, 445, 52, 62, 22, MINT],
  [1125, 440, 56, 42, -24, MINT], [1180, 452, 30, 64, 28, MINT], [1498, 378, 40, 40, 10, ORANGE], [20, 500, 80, 18, 4, ORANGE],
]

export async function drawBanner(b: Record<string, string>): Promise<string> {
  await loadFonts()
  const canvas = document.createElement('canvas')
  canvas.width = 1500
  canvas.height = 500
  const g = canvas.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = '#F9F0E3'
  g.fillRect(0, 0, 1500, 500)
  for (const [x, y, w, h, angle, color] of CONFETTI) {
    g.save()
    g.translate(x, y)
    g.rotate((angle * Math.PI) / 180)
    g.fillStyle = color
    g.beginPath()
    g.moveTo(-w / 2, -h / 2)
    g.lineTo(w / 2, -h / 2 + 6)
    g.lineTo(w / 2 - 6, h / 2)
    g.lineTo(-w / 2 + 4, h / 2 - 5)
    g.closePath()
    g.fill()
    g.restore()
  }

  // Shrinks a line until it fits inside the banner.
  const fit = (text: string, size: number, font: (s: number) => string) => {
    g.font = font(size)
    const width = g.measureText(text).width
    if (width > 1420) g.font = font(Math.floor((size * 1420) / width))
  }
  const kicker = (b.kicker ?? '').toUpperCase()
  const title = (b.title ?? '').toUpperCase()
  const bold = (b.bold ?? '').trim().toUpperCase()

  g.fillStyle = g.strokeStyle = '#081B30'
  g.textAlign = 'center'
  g.letterSpacing = '3px'
  fit(kicker, 46, s => `italic ${s}px "Instrument Serif", Georgia, serif`)
  g.fillText(kicker, 750, 134)

  g.letterSpacing = '1px'
  g.textAlign = 'left'
  fit(title, 170, s => `italic ${s}px "Instrument Serif", Georgia, serif`)
  const at = bold ? title.indexOf(bold) : -1
  const parts = at < 0 ? [title] : [title.slice(0, at), bold, title.slice(at + bold.length)]
  let x = 750 - parts.reduce((sum, p) => sum + g.measureText(p).width, 0) / 2
  parts.forEach((part, i) => {
    g.fillText(part, x, 298)
    if (i === 1) { g.lineWidth = 3.5; g.strokeText(part, x, 298) }
    x += g.measureText(part).width
  })

  g.textAlign = 'center'
  g.letterSpacing = '0px'
  fit(b.subtitle ?? '', 38, s => `700 ${s}px "Bricolage Grotesque", Helvetica, Arial, sans-serif`)
  g.fillText(b.subtitle ?? '', 750, 392)
  return canvas.toDataURL('image/png')
}
