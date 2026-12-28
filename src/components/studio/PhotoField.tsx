'use client'

import { useState } from 'react'
import { ImageIcon } from 'lucide-react'

interface Photo { name: string; url: string }

// Loaded once per visit, the first time a picker is opened.
let cache: Promise<{ photos: Photo[]; warning?: string }> | null = null
function loadPhotos() {
  cache ??= fetch('/api/studio/photos')
    .then(async r => { if (!r.ok) throw new Error(); return r.json() as Promise<{ photos: Photo[]; warning?: string }> })
    .catch(e => { cache = null; throw e })
  return cache
}

// The store's image server can resize and crop; other addresses are used as they are.
const sized = (url: string, params: string) => url.includes('cdn.shopify.com') || url.includes('/cdn/shop/') ? `${url}${url.includes('?') ? '&' : '?'}${params}` : url

export function PhotoField({ label, hint, value, tall, onChange, inputStyle, labelStyle }: {
  label: string; hint?: string; value: string; tall: boolean; onChange: (url: string) => void
  inputStyle: React.CSSProperties; labelStyle: React.CSSProperties
}) {
  const [open, setOpen] = useState(false)
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  function toggle() {
    setOpen(o => !o)
    if (!open && !photos) {
      setProblem(null)
      loadPhotos()
        .then(d => { setPhotos(d.photos); setProblem(d.warning ?? null) })
        .catch(() => setProblem('Photos could not load. You can still paste a link.'))
    }
  }

  return (
    <div style={{ minWidth: 0 }}>
      <p style={{ ...labelStyle, marginTop: 8 }}>{label}</p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value && <img src={sized(value, 'width=80')} alt="" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6, flex: 'none' }} />}
        <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} style={{ ...inputStyle, minWidth: 0 }} placeholder="https://" />
        <button type="button" onClick={toggle} aria-expanded={open} style={{ ...inputStyle, width: 'auto', flex: 'none', cursor: 'pointer', display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 600 }}>
          <ImageIcon size={14} /> {open ? 'Close' : 'Choose photo'}
        </button>
      </div>
      {hint && <span style={{ fontSize: 11, color: '#9A9A9A' }}>{hint}</span>}
      {open && (
        <div style={{ marginTop: 8 }}>
          {problem && <p role="alert" style={{ fontSize: 12, color: '#9A3A2A', margin: '0 0 6px' }}>{problem}</p>}
          {!photos && !problem && <p style={{ fontSize: 12, color: '#747474', margin: 0 }}>Loading photos…</p>}
          {photos && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
              {photos.map(p => (
                <button type="button" key={p.url} title={p.name} aria-label={`Use photo: ${p.name}`}
                  onClick={() => { onChange(sized(p.url, tall ? 'width=600&height=800&crop=center' : 'width=1200')); setOpen(false) }}
                  style={{ padding: 0, border: '1px solid rgba(216,210,198,0.8)', borderRadius: 8, overflow: 'hidden', background: '#fff', cursor: 'pointer', aspectRatio: '1 / 1' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={sized(p.url, 'width=200')} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
