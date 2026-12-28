'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { OrderMarginPanel } from '@/components/OrderMarginPanel'
import type { OrderMargin } from '@/lib/orderMargin'

// The order sidebar, shared by Inventory and the month sidebar on Today.

const FONT: React.CSSProperties = { fontFamily: "'Jost', system-ui, sans-serif" }
const SERIF: React.CSSProperties = { fontFamily: "'Cormorant Garamond', Georgia, serif" }

interface OrderData {
  id: number
  shopify_id: string
  order_number: number
  email: string
  first_name: string | null
  last_name: string | null
  phone: string | null
  total_price: number
  subtotal_price: number
  financial_status: string
  fulfillment_status: string | null
  line_items: string
  created_at: string
  total_tax: number
  total_discounts: number
  total_shipping: number
  discount_codes: string
  margin?: OrderMargin | null
  order_name?: string | null
}

interface OrderLineItem {
  id: number
  title: string
  name: string
  quantity: number
  fulfillable_quantity: number
  price: string
  sku: string
  variant_title: string | null
  total_discount: string
}

// `shop` is the shop name to head the order with, when the caller knows it (Faire orders often carry only that).
export function OrderSidebar({ orderNumber, onClose, shop }: { orderNumber: number; onClose: () => void; shop?: string }) {
  const [order, setOrder] = useState<OrderData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/inventory/order/${orderNumber}`)
      .then(r => r.json())
      .then(d => setOrder(d))
      .finally(() => setLoading(false))
  }, [orderNumber])

  const shopifyUrl = order
    ? `https://admin.shopify.com/store/eiy0fe-13/orders/${order.shopify_id}`
    : null

  const lineItems: OrderLineItem[] = (() => {
    if (!order) return []
    try { return JSON.parse(order.line_items) } catch { return [] }
  })()

  const discountCodes: { code: string; amount: string }[] = (() => {
    if (!order) return []
    try { return JSON.parse(order.discount_codes) } catch { return [] }
  })()

  const STAT_ROW = (label: string, val: string, highlight?: boolean) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderBottom: '1px solid rgba(216,210,198,0.4)' }}>
      <span style={{ fontSize: 12, color: '#747474', ...FONT }}>{label}</span>
      <span style={{ fontSize: 12.5, fontWeight: highlight ? 700 : 500, color: '#2C2C2C', ...FONT }}>{val}</span>
    </div>
  )

  return (
    <>
      <div className="fixed inset-0 z-40" style={{ background: 'rgba(116,116,116,0.25)' }} onClick={onClose} />
      <div className="fixed bottom-0 left-0 right-0 z-50 flex flex-col bg-white shadow-2xl bottom-sheet-wrap md:top-0 md:left-auto md:w-[400px]">
        {/* Header */}
        <div style={{ padding: '22px 24px', borderBottom: '1px solid rgba(216,210,198,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.6)', margin: '0 0 4px', ...FONT }}>Shopify Order</p>
            <h2 style={{ ...SERIF, fontSize: 22, fontWeight: 700, margin: 0, color: '#2C2C2C' }}>{order?.order_name || `#${orderNumber}`}</h2>
            {shop && shop !== [order?.first_name, order?.last_name].filter(Boolean).join(' ') && (
              <p style={{ fontSize: 14, fontWeight: 600, color: '#2C2C2C', margin: '4px 0 0', ...FONT }}>{shop}</p>
            )}
            {order && (order.first_name || order.last_name) && (
              <p style={{ fontSize: 14, fontWeight: 600, color: '#2C2C2C', margin: '4px 0 0', ...FONT }}>
                {[order.first_name, order.last_name].filter(Boolean).join(' ')}
              </p>
            )}
            {order && order.email && (
              <p style={{ fontSize: 12, color: '#747474', margin: '2px 0 0', ...FONT }}>{order.email}</p>
            )}
            {order && order.phone && (
              <p style={{ fontSize: 12, color: '#747474', margin: '1px 0 0', ...FONT }}>{order.phone}</p>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {shopifyUrl && (
              <a href={shopifyUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, fontWeight: 600, color: '#3d7684', textDecoration: 'none', ...FONT, display: 'flex', alignItems: 'center', gap: 4 }}>
                <ExternalLink size={12} /> Shopify
              </a>
            )}
            <button onClick={onClose} style={{ border: 'none', background: 'transparent', color: 'rgba(116,116,116,0.5)', cursor: 'pointer', padding: 6, display: 'flex' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {loading ? (
            <p style={{ color: '#747474', fontSize: 13, ...FONT }}>Loading…</p>
          ) : !order ? (
            <p style={{ color: '#C27A54', fontSize: 13, ...FONT }}>Order not found.</p>
          ) : (
            <>
              {/* Status badges */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[
                  { label: order.financial_status, ok: order.financial_status === 'paid' },
                  { label: order.fulfillment_status ?? 'unfulfilled', ok: order.fulfillment_status === 'fulfilled' },
                ].map(({ label, ok }) => (
                  <span key={label} style={{
                    fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase',
                    padding: '3px 10px', borderRadius: 999,
                    background: ok ? 'rgba(92,138,63,0.12)' : 'rgba(194,122,84,0.12)',
                    color: ok ? '#5c8a3f' : '#C27A54',
                    border: `1px solid ${ok ? 'rgba(92,138,63,0.25)' : 'rgba(194,122,84,0.25)'}`,
                    ...FONT,
                  }}>{label}</span>
                ))}
              </div>

              {/* Date */}
              {STAT_ROW('Placed', new Date(order.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}
              {discountCodes.length > 0 && STAT_ROW('Discount', discountCodes.map(d => d.code).join(', '))}

              {/* Line items */}
              <div>
                <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(116,116,116,0.6)', margin: '0 0 10px', ...FONT }}>Items</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {lineItems.map(item => {
                    const lineTotal = parseFloat(item.price) * item.quantity - parseFloat(item.total_discount || '0')
                    const unfulfilled = item.fulfillable_quantity > 0
                    return (
                      <div key={item.id} style={{
                        display: 'flex', alignItems: 'flex-start', gap: 12,
                        padding: '11px 14px', background: '#FAF9F6', borderRadius: 8, marginBottom: 4,
                        border: unfulfilled ? '1px solid rgba(194,122,84,0.2)' : '1px solid transparent',
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: 13, fontWeight: 600, color: '#2C2C2C', margin: '0 0 2px', ...FONT }}>{item.title}</p>
                          {item.variant_title && (
                            <p style={{ fontSize: 11, color: '#747474', margin: '0 0 4px', ...FONT }}>{item.variant_title}</p>
                          )}
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 11.5, color: '#747474', ...FONT }}>qty {item.quantity}</span>
                            {unfulfilled && (
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: '#C27A54', ...FONT }}>
                                {item.fulfillable_quantity} to pack
                              </span>
                            )}
                            {item.sku && <span style={{ fontSize: 10.5, color: 'rgba(116,116,116,0.5)', ...FONT }}>SKU: {item.sku}</span>}
                          </div>
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 600, color: '#2C2C2C', flexShrink: 0, ...FONT }}>
                          ${lineTotal.toFixed(2)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Totals */}
              <div style={{ background: '#FBF0E3', borderRadius: 10, padding: '14px 16px' }}>
                {[
                  { label: 'Subtotal', val: `$${Number(order.subtotal_price).toFixed(2)}` },
                  order.total_discounts > 0 && { label: 'Discounts', val: `-$${Number(order.total_discounts).toFixed(2)}` },
                  order.total_shipping > 0 && { label: 'Shipping', val: `$${Number(order.total_shipping).toFixed(2)}` },
                  { label: 'Tax', val: `$${Number(order.total_tax).toFixed(2)}` },
                ].filter(Boolean).map((r) => {
                  const row = r as { label: string; val: string }
                  return (
                    <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid rgba(216,210,198,0.4)' }}>
                      <span style={{ fontSize: 12, color: '#747474', ...FONT }}>{row.label}</span>
                      <span style={{ fontSize: 12, color: '#2C2C2C', ...FONT }}>{row.val}</span>
                    </div>
                  )
                })}
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#2C2C2C', ...FONT }}>Total</span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#2C2C2C', ...FONT }}>${Number(order.total_price).toFixed(2)}</span>
                </div>
              </div>

              {/* Margin per order (A16) */}
              <OrderMarginPanel orderNumber={order.order_number} />
            </>
          )}
        </div>
      </div>
    </>
  )
}
