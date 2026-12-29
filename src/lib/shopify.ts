import type { Client } from '@libsql/client'
import { settleShippedOrder, type ShipLineItem } from './shipCatchup'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ShopifyConfig {
  id: number
  store_url: string
  access_token: string
  last_synced_at: string | null
  theme_id: string | null
}

export interface ShopifyLineItem {
  id: number
  product_id: number | null
  variant_id: number | null
  inventory_item_id: number | null
  title: string
  quantity: number
  price: string
  variant_title: string | null
}

export interface ShopifyDiscountCode {
  code: string
  amount: string
  type: string
}

export interface ShopifyShippingLine {
  price: string
}

export interface ShopifyOrder {
  id: number
  order_number: number
  email: string | null
  total_price: string
  subtotal_price: string
  total_tax: string
  total_discounts: string
  shipping_lines: ShopifyShippingLine[]
  discount_codes: ShopifyDiscountCode[]
  financial_status: string
  fulfillment_status: string | null
  line_items: ShopifyLineItem[]
  created_at: string
  processed_at: string | null
  name?: string            // the order name Shopify and Faire show, e.g. "#13109001" or "#K2RZFJBRG3"
  // Kept for margin per order (A16): Faire puts its commission and processing fee in note_attributes.
  note_attributes?: { name: string; value: string }[]
  source_name?: string | null
  tags?: string | null
  payment_gateway_names?: string[]
  current_subtotal_price?: string | null
  current_total_price?: string | null
  // Automatic discounts (e.g. FRIENDS&FAMILYSHIPPING) only show here, not in discount_codes.
  discount_applications?: ShopifyDiscountApplication[]
}

export interface ShopifyDiscountApplication {
  target_type: string            // 'line_item' | 'shipping_line'
  type?: string                  // 'automatic' | 'discount_code' | 'manual' | 'script'
  title?: string
  code?: string
  description?: string
}

/** Names of the discounts that took money off shipping, e.g. ["FRIENDS&FAMILYSHIPPING"]. */
export function shippingDiscountNames(apps: ShopifyDiscountApplication[] | undefined): string[] {
  return (apps ?? [])
    .filter(d => d.target_type === 'shipping_line')
    .map(d => String(d.title || d.code || d.description || '').trim())
    .filter(Boolean)
}

export interface ShopifyProductVariant {
  id: number
  inventory_item_id: number
  inventory_quantity: number
  price: string
  title: string
}

export interface ShopifyProduct {
  id: number
  title: string
  handle: string
  status: string
  variants: ShopifyProductVariant[]
}

export interface ShopifyCustomer {
  id: number
  email: string | null
  first_name: string | null
  last_name: string | null
  phone: string | null
  orders_count: number
  total_spent: string
  tags: string
  note: string | null
  created_at: string
  updated_at: string
}

export interface ShopifyLocation {
  id: number
  name: string
  active: boolean
}

export interface ShopifyShop {
  id: number
  name: string
  email: string
  myshopify_domain: string
}

export interface ShopifyFetchOrdersParams {
  created_at_min?: string
  created_at_max?: string
  limit?: number
  status?: string
}

export interface SyncResult {
  orders_synced: number
  products_synced: number
  customers_synced: number
  synced_at: string
}

// ─── Config ───────────────────────────────────────────────────────────────────

export async function getShopifyConfig(db: Client): Promise<ShopifyConfig | null> {
  const row = (await db.execute({sql: 'SELECT * FROM shopify_config WHERE id = 1', args: []})).rows[0] as unknown as ShopifyConfig | undefined
  return row ?? null
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function shopifyFetch(config: ShopifyConfig, path: string, options: RequestInit = {}) {
  return fetch(`https://${config.store_url}/admin/api/2024-01${path}`, {
    ...options,
    headers: {
      'X-Shopify-Access-Token': config.access_token,
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  })
}

// ─── Theme-scoped fetch ───────────────────────────────────────────────────────

/** Call a Shopify Admin API endpoint scoped to a specific theme. */
export function shopifyThemeFetch(config: ShopifyConfig, path: string, options: RequestInit = {}) {
  if (!config.theme_id) throw new Error('No theme_id configured in Shopify settings')
  return shopifyFetch(config, `/themes/${config.theme_id}${path}`, options)
}

// ─── Connection test ──────────────────────────────────────────────────────────

export async function testShopifyConnection(config: ShopifyConfig): Promise<ShopifyShop> {
  const res = await shopifyFetch(config, '/shop.json')
  if (!res.ok) throw new Error(`Shopify connection failed (${res.status}): ${await res.text()}`)
  const data = await res.json() as { shop: ShopifyShop }
  return data.shop
}

/** The messages on an order's timeline, including shipping label purchases. */
export async function fetchOrderEvents(config: ShopifyConfig, orderId: string): Promise<string[]> {
  const res = await shopifyFetch(config, `/orders/${orderId}/events.json?limit=100`)
  if (!res.ok) throw new Error(`Shopify order events failed (${res.status})`)
  const data = await res.json() as { events: { message?: string }[] }
  return data.events.map(e => String(e.message ?? ''))
}

// ─── Fetch orders ─────────────────────────────────────────────────────────────

export async function fetchOrders(
  config: ShopifyConfig,
  params: ShopifyFetchOrdersParams = {},
): Promise<ShopifyOrder[]> {
  const query = new URLSearchParams({
    limit: String(params.limit ?? 250),
    status: params.status ?? 'any',
  })
  if (params.created_at_min) query.set('created_at_min', params.created_at_min)
  if (params.created_at_max) query.set('created_at_max', params.created_at_max)

  const res = await shopifyFetch(config, `/orders.json?${query}`)
  if (!res.ok) throw new Error(`Failed to fetch orders (${res.status}): ${await res.text()}`)
  const data = await res.json() as { orders: ShopifyOrder[] }
  return data.orders
}

// ─── Fetch products ───────────────────────────────────────────────────────────

export async function fetchProducts(config: ShopifyConfig): Promise<ShopifyProduct[]> {
  const res = await shopifyFetch(config, '/products.json?limit=250')
  if (!res.ok) throw new Error(`Failed to fetch products (${res.status}): ${await res.text()}`)
  const data = await res.json() as { products: ShopifyProduct[] }
  return data.products
}

// ─── Fetch customers ──────────────────────────────────────────────────────────

export async function fetchCustomers(config: ShopifyConfig): Promise<ShopifyCustomer[]> {
  const res = await shopifyFetch(config, '/customers.json?limit=250')
  if (!res.ok) throw new Error(`Failed to fetch customers (${res.status}): ${await res.text()}`)
  const data = await res.json() as { customers: ShopifyCustomer[] }
  return data.customers
}

// ─── Fetch locations ──────────────────────────────────────────────────────────

export async function fetchLocations(config: ShopifyConfig): Promise<ShopifyLocation[]> {
  const res = await shopifyFetch(config, '/locations.json')
  if (!res.ok) throw new Error(`Failed to fetch locations (${res.status}): ${await res.text()}`)
  const data = await res.json() as { locations: ShopifyLocation[] }
  return data.locations
}

// ─── Order actions ────────────────────────────────────────────────────────────

export async function fulfillOrder(
  config: ShopifyConfig,
  orderId: number,
  locationId: string,
): Promise<void> {
  // Create fulfillment order first
  const foRes = await shopifyFetch(config, `/orders/${orderId}/fulfillment_orders.json`)
  if (!foRes.ok) throw new Error(`Failed to get fulfillment orders (${foRes.status})`)
  const foData = await foRes.json() as { fulfillment_orders: Array<{ id: number }> }
  const fulfillmentOrderIds = foData.fulfillment_orders.map(fo => ({ fulfillment_order_id: fo.id }))

  const res = await shopifyFetch(config, '/fulfillments.json', {
    method: 'POST',
    body: JSON.stringify({
      fulfillment: {
        message: 'Fulfilled via WDP Dashboard',
        notify_customer: true,
        line_items_by_fulfillment_order: fulfillmentOrderIds,
      },
    }),
  })
  if (!res.ok) throw new Error(`Failed to fulfill order (${res.status}): ${await res.text()}`)
}

export async function cancelOrder(config: ShopifyConfig, orderId: number): Promise<void> {
  const res = await shopifyFetch(config, `/orders/${orderId}/cancel.json`, { method: 'POST', body: '{}' })
  if (!res.ok) throw new Error(`Failed to cancel order (${res.status}): ${await res.text()}`)
}

// ─── Inventory actions ────────────────────────────────────────────────────────

export async function updateInventoryLevel(
  config: ShopifyConfig,
  inventoryItemId: string,
  locationId: string,
  available: number,
): Promise<void> {
  const res = await shopifyFetch(config, '/inventory_levels/set.json', {
    method: 'POST',
    body: JSON.stringify({ inventory_item_id: inventoryItemId, location_id: locationId, available }),
  })
  if (!res.ok) throw new Error(`Failed to update inventory (${res.status}): ${await res.text()}`)
}

// ─── Product/price actions ────────────────────────────────────────────────────

export async function updateVariantPrice(
  config: ShopifyConfig,
  variantId: string,
  price: string,
): Promise<void> {
  const res = await shopifyFetch(config, `/variants/${variantId}.json`, {
    method: 'PUT',
    body: JSON.stringify({ variant: { id: variantId, price } }),
  })
  if (!res.ok) throw new Error(`Failed to update variant price (${res.status}): ${await res.text()}`)
}

// ─── Customer actions ─────────────────────────────────────────────────────────

export interface ShopifyProductPatch {
  title?: string
  status?: string
  body_html?: string
  tags?: string
  product_type?: string
  vendor?: string
}

export interface ShopifyProductCreate {
  title: string
  body_html?: string
  vendor?: string
  product_type?: string
  tags?: string
  status?: string
  variants?: Array<{ price: string; compare_at_price?: string; sku?: string }>
}

export async function updateProduct(
  config: ShopifyConfig,
  productId: string,
  patch: ShopifyProductPatch,
): Promise<void> {
  const res = await shopifyFetch(config, `/products/${productId}.json`, {
    method: 'PUT',
    body: JSON.stringify({ product: { id: productId, ...patch } }),
  })
  if (!res.ok) throw new Error(`Failed to update product (${res.status}): ${await res.text()}`)
}

export async function createProduct(
  config: ShopifyConfig,
  data: ShopifyProductCreate,
): Promise<ShopifyProduct & { body_html?: string; tags?: string; vendor?: string }> {
  const res = await shopifyFetch(config, '/products.json', {
    method: 'POST',
    body: JSON.stringify({
      product: {
        vendor: 'Weeknight Dinner Party',
        status: 'draft',
        ...data,
      },
    }),
  })
  if (!res.ok) throw new Error(`Failed to create product (${res.status}): ${await res.text()}`)
  const json = await res.json() as { product: ShopifyProduct & { body_html?: string; tags?: string; vendor?: string } }
  return json.product
}

export async function updateCustomer(
  config: ShopifyConfig,
  customerId: string,
  patch: { note?: string; tags?: string },
): Promise<void> {
  const res = await shopifyFetch(config, `/customers/${customerId}.json`, {
    method: 'PUT',
    body: JSON.stringify({ customer: { id: customerId, ...patch } }),
  })
  if (!res.ok) throw new Error(`Failed to update customer (${res.status}): ${await res.text()}`)
}

// ─── Sync ─────────────────────────────────────────────────────────────────────

async function backfillOrderDetails(db: Client, config: ShopifyConfig) {
  const missing = (await db.execute({ sql: `SELECT shopify_id FROM shopify_orders WHERE shipping_discounts IS NULL OR order_name IS NULL`, args: [] })).rows as unknown as { shopify_id: string }[]
  for (let i = 0; i < missing.length; i += 250) {
    const ids = missing.slice(i, i + 250).map(r => String(r.shopify_id)).join(',')
    const res = await shopifyFetch(config, `/orders.json?status=any&limit=250&ids=${ids}&fields=id,name,discount_applications`)
    if (!res.ok) { console.warn('[Shopify sync] Order detail backfill skipped:', res.status); return }
    const { orders } = await res.json() as { orders: Pick<ShopifyOrder, 'id' | 'name' | 'discount_applications'>[] }
    for (const o of orders) {
      await db.execute({
        sql: `UPDATE shopify_orders SET shipping_discounts = ?, order_name = COALESCE(order_name, ?) WHERE shopify_id = ?`,
        args: [JSON.stringify(shippingDiscountNames(o.discount_applications)), o.name ?? null, String(o.id)],
      })
    }
  }
}

export async function syncShopifyData(db: Client): Promise<SyncResult> {
  const config = await getShopifyConfig(db)
  if (!config) throw new Error('Shopify not configured')

  // Ensure inventory_deducted column exists (safe no-op if already present)
  try { await db.execute({ sql: `ALTER TABLE shopify_orders ADD COLUMN inventory_deducted INTEGER NOT NULL DEFAULT 0`, args: [] }) } catch { /* already exists */ }
  // Margin per order (A16): order details Faire fills in, and what is left after refunds.
  // The live database skips initSchema, so these are added here (safe no-op if present).
  for (const col of ['order_name TEXT', 'note_attributes TEXT', 'source_name TEXT', 'tags TEXT', 'payment_gateways TEXT', 'current_subtotal_price REAL', 'current_total_price REAL', 'shipping_discounts TEXT']) {
    try { await db.execute({ sql: `ALTER TABLE shopify_orders ADD COLUMN ${col}`, args: [] }) } catch { /* already exists */ }
  }

  // ── Orders (90 days) — graceful if read_all_orders scope is missing ──
  let ordersCount = 0
  try {
    const ninetyDaysAgo = new Date()
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90)
    const orders = await fetchOrders(config, { created_at_min: ninetyDaysAgo.toISOString(), limit: 250 })

    const upsertOrderSql = `
      INSERT INTO shopify_orders
        (shopify_id, order_number, email, total_price, subtotal_price, total_tax,
         total_discounts, total_shipping, discount_codes, financial_status,
         fulfillment_status, line_items, created_at, processed_at,
         note_attributes, source_name, tags, payment_gateways, current_subtotal_price, current_total_price, order_name,
         shipping_discounts)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(shopify_id) DO UPDATE SET
        order_number = excluded.order_number,
        email = excluded.email,
        total_price = excluded.total_price,
        subtotal_price = excluded.subtotal_price,
        total_tax = excluded.total_tax,
        total_discounts = excluded.total_discounts,
        total_shipping = excluded.total_shipping,
        discount_codes = excluded.discount_codes,
        financial_status = excluded.financial_status,
        fulfillment_status = excluded.fulfillment_status,
        line_items = excluded.line_items,
        created_at = excluded.created_at,
        processed_at = excluded.processed_at,
        note_attributes = excluded.note_attributes,
        source_name = excluded.source_name,
        tags = excluded.tags,
        payment_gateways = excluded.payment_gateways,
        current_subtotal_price = excluded.current_subtotal_price,
        current_total_price = excluded.current_total_price,
        order_name = excluded.order_name,
        shipping_discounts = excluded.shipping_discounts,
        synced_at = datetime('now')
    `

    for (const o of orders) {
      const totalShipping = (o.shipping_lines ?? []).reduce(
        (sum, s) => sum + parseFloat(s.price ?? '0'), 0
      )
      await db.execute({ sql: upsertOrderSql, args: [
        String(o.id), o.order_number, o.email ?? null,
        parseFloat(o.total_price), parseFloat(o.subtotal_price),
        parseFloat(o.total_tax ?? '0'), parseFloat(o.total_discounts ?? '0'),
        totalShipping, JSON.stringify(o.discount_codes ?? []),
        o.financial_status, o.fulfillment_status ?? null,
        JSON.stringify(o.line_items), o.created_at, o.processed_at ?? null,
        JSON.stringify(o.note_attributes ?? []), o.source_name ?? null, o.tags ?? null,
        JSON.stringify(o.payment_gateway_names ?? []),
        o.current_subtotal_price != null ? parseFloat(o.current_subtotal_price) : null,
        o.current_total_price != null ? parseFloat(o.current_total_price) : null,
        o.name ?? null,
        JSON.stringify(shippingDiscountNames(o.discount_applications)),
      ]})

      // Settle newly-fulfilled orders once (inventory_deducted flag). Logged jars leave On Hand;
      // jars shipped without a pack log count as packed at shipping and use up Labeled jars and
      // supplies (src/lib/shipCatchup.ts). Before 2026-12-02 only On Hand moved here.
      if (o.fulfillment_status === 'fulfilled') {
        try {
          await settleShippedOrder(db, { shopifyId: String(o.id), orderNumber: o.order_number, lineItems: o.line_items as unknown as ShipLineItem[] }, i => i.quantity ?? 0)
        } catch (deductErr) {
          console.error(`[Shopify sync] Failed to settle shipped order ${o.order_number}:`, (deductErr as Error).message)
        }
      }
    }
    ordersCount = orders.length

    // Orders older than 90 days are not refetched above. Fill in their shipping discounts and
    // Shopify names once, so after-shipping margin and order names cover every stored order.
    try { await backfillOrderDetails(db, config) } catch (e) { console.warn("[Shopify sync] Order detail backfill failed:", (e as Error).message) }
  } catch (err) {
    console.warn('[Shopify sync] Orders skipped (missing read_all_orders scope?):', (err as Error).message)
  }

  // ── Products ──
  const shopifyProducts = await fetchProducts(config)
  const localProducts = (await db.execute({sql: 'SELECT id, slug FROM products', args: []})).rows as unknown as { id: number; slug: string }[]
  const slugToId = new Map(localProducts.map(p => [p.slug, p.id]))

  const upsertProductSql = `
    INSERT INTO shopify_products
      (shopify_id, title, handle, status, inventory_quantity, inventory_item_id, product_id, raw)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(shopify_id) DO UPDATE SET
      title = excluded.title,
      handle = excluded.handle,
      status = excluded.status,
      inventory_item_id = excluded.inventory_item_id,
      product_id = excluded.product_id,
      raw = excluded.raw,
      synced_at = datetime('now')
  `

  for (const p of shopifyProducts) {
    const totalInventory = p.variants.reduce((sum, v) => sum + (v.inventory_quantity ?? 0), 0)
    const localId = slugToId.get(p.handle) ?? null
    const inventoryItemId = p.variants[0]?.inventory_item_id ? String(p.variants[0].inventory_item_id) : null
    await db.execute({ sql: upsertProductSql, args: [
      String(p.id), p.title, p.handle, p.status,
      totalInventory, inventoryItemId, localId, JSON.stringify(p),
    ]})
  }

  // ── Customers ──
  const customers = await fetchCustomers(config)

  const upsertCustomerSql = `
    INSERT INTO shopify_customers
      (shopify_id, email, first_name, last_name, phone, orders_count, total_spent, tags, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(shopify_id) DO UPDATE SET
      email = excluded.email,
      first_name = excluded.first_name,
      last_name = excluded.last_name,
      phone = excluded.phone,
      orders_count = excluded.orders_count,
      total_spent = excluded.total_spent,
      tags = excluded.tags,
      note = excluded.note,
      updated_at = excluded.updated_at,
      synced_at = datetime('now')
  `

  for (const c of customers) {
    await db.execute({ sql: upsertCustomerSql, args: [
      String(c.id), c.email ?? null, c.first_name ?? null, c.last_name ?? null,
      c.phone ?? null, c.orders_count, parseFloat(c.total_spent),
      c.tags, c.note ?? null, c.created_at, c.updated_at,
    ]})
  }

  // ── Locations ──
  const locations = await fetchLocations(config)
  const upsertLocationSql = `
    INSERT INTO shopify_locations (shopify_id, name, active)
    VALUES (?, ?, ?)
    ON CONFLICT(shopify_id) DO UPDATE SET name = excluded.name, active = excluded.active
  `
  for (const l of locations) {
    await db.execute({ sql: upsertLocationSql, args: [String(l.id), l.name, l.active ? 1 : 0] })
  }

  // ── Clean up stale labeled_jars ──
  // If inventory already covers open order demand for a product, those labeled jars
  // were packed and shipped without being logged — zero them out.
  try {
    const labeledRows = (await db.execute({ sql: `SELECT shopify_product_id, qty FROM labeled_jars WHERE qty > 0`, args: [] })).rows as unknown as { shopify_product_id: string; qty: number }[]
    if (labeledRows.length > 0) {
      const openOrderRows = (await db.execute({ sql: `SELECT line_items FROM shopify_orders WHERE fulfillment_status IS NULL OR fulfillment_status IN ('unfulfilled','partial')`, args: [] })).rows as unknown as { line_items: string }[]
      const openDemand: Record<string, number> = {}
      for (const r of openOrderRows) {
        let items: { product_id: number; quantity: number; fulfillable_quantity?: number }[] = []
        try { items = JSON.parse(r.line_items) } catch { continue }
        for (const item of items) {
          const pid = String(item.product_id)
          openDemand[pid] = (openDemand[pid] ?? 0) + (item.fulfillable_quantity ?? item.quantity ?? 0)
        }
      }
      const invRows = (await db.execute({ sql: `SELECT shopify_id, inventory_quantity FROM shopify_products`, args: [] })).rows as unknown as { shopify_id: string; inventory_quantity: number }[]
      const invMap: Record<string, number> = {}
      for (const r of invRows) invMap[r.shopify_id] = r.inventory_quantity

      for (const lj of labeledRows) {
        const needed = openDemand[lj.shopify_product_id] ?? 0
        const onHand = invMap[lj.shopify_product_id] ?? 0
        if (onHand >= needed) {
          await db.execute({ sql: `UPDATE labeled_jars SET qty = 0 WHERE shopify_product_id = ?`, args: [lj.shopify_product_id] })
        }
      }
    }
  } catch (cleanupErr) {
    console.warn('[Shopify sync] labeled_jars cleanup failed:', (cleanupErr as Error).message)
  }

  const now = new Date().toISOString()
  await db.execute({sql: 'UPDATE shopify_config SET last_synced_at = ? WHERE id = 1', args: [now]})

  return { orders_synced: ordersCount, products_synced: shopifyProducts.length, customers_synced: customers.length, synced_at: now }
}
