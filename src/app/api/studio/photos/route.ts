import { NextResponse } from 'next/server'

// Photos for the Studio's picker: what was used in past campaigns, then the product photos on the store.
// Read only. Both sources are already public.

const PAST = [
  'https://d3k81ch9hvuctc.cloudfront.net/company/VJHmqh/images/7fa3bf9d-de87-492a-8ab7-8f28945a4c3d.png',
  'https://cdn.klaviyomail.com/company/VJHmqh/images/af04ddfc-2888-42c0-96a8-ba89be98747b.jpeg',
  'https://cdn.klaviyomail.com/company/VJHmqh/images/5facdc3e-1652-4bfb-82ce-e5a889121fb3.jpeg',
  'https://weeknightdinnerparty.com/cdn/shop/files/Tezza-4081_9229362f-3ed6-439e-807f-71438be8cce9.jpg?v=1793819370',
  'https://weeknightdinnerparty.com/cdn/shop/files/Tezza-7939_5fb345a4-c5ee-4874-9410-7e0f6493db4a.png?v=1793823647',
  'https://weeknightdinnerparty.com/cdn/shop/files/Tezza-7096.jpg?v=1793817278',
  'https://weeknightdinnerparty.com/cdn/shop/files/Tezza-0786_3f6e8c2b-21b6-4b8b-b07c-e1068ecb2b0b.jpg?v=1793895999',
  'https://weeknightdinnerparty.com/cdn/shop/files/46476D44-299D-46CE-8037-51765CBC8A83.jpg?v=1788227644',
  'https://weeknightdinnerparty.com/cdn/shop/files/E474CFC5-E26A-40EF-A126-86A00CF0B83C.jpg?v=1788144046',
  'https://weeknightdinnerparty.com/cdn/shop/articles/Tezza-0948.jpg?v=1779065844',
  'https://weeknightdinnerparty.com/cdn/shop/articles/0F0A5437-4_7eea58bd-d064-48cc-acc9-a5d752144503.jpg?v=1776902908',
  'https://weeknightdinnerparty.com/cdn/shop/articles/Crackers.jpg?v=1787778185',
  'https://weeknightdinnerparty.com/cdn/shop/files/0D09718C-C8DB-41BF-BC20-D79C13BD21CF.jpg?v=1788227617',
  'https://weeknightdinnerparty.com/cdn/shop/articles/0F0A5507-3.png?v=1785851245',
  'https://d3k81ch9hvuctc.cloudfront.net/company/VJHmqh/images/38720a07-6bef-4a0f-8483-ae43c0376a5c.jpeg',
  'https://weeknightdinnerparty.com/cdn/shop/files/IMG_9946.jpg?v=1793891751',
  'https://weeknightdinnerparty.com/cdn/shop/files/IMG_9948.jpg?v=1793891749',
  'https://weeknightdinnerparty.com/cdn/shop/files/IMG_9945.jpg?v=1793891746',
  'https://weeknightdinnerparty.com/cdn/shop/files/IMG_9947.jpg?v=1793891743',
]

export async function GET() {
  const photos = PAST.map(url => ({ name: 'Past email', url }))
  try {
    const res = await fetch('https://weeknightdinnerparty.com/products.json?limit=250', { cache: 'no-store' })
    if (!res.ok) throw new Error(`store answered ${res.status}`)
    const data = await res.json() as { products: { title: string; images: { src: string }[] }[] }
    for (const p of data.products) for (const img of p.images.slice(0, 5)) {
      if (!photos.some(x => x.url === img.src)) photos.push({ name: p.title, url: img.src })
    }
    return NextResponse.json({ photos })
  } catch (e) {
    console.error('studio photos:', e)
    return NextResponse.json({ photos, warning: 'Store photos could not load. Past email photos are still here.' })
  }
}
