import type { Client } from '@libsql/client'

// Which open order each packed jar is set aside for. The one place this is worked out, so the Orders tab,
// Reassign, the pack log and stock corrections all agree.

export interface LineItem {
  title: string
  quantity: number
  fulfillable_quantity: number
  product_id: number
  price: string
  sku: string
  variant_title: string | null
  properties?: { name: string; value: string }[]
}

export interface ExpandedItem {
  title: string
  variantTitle: string | null
  sku: string
  price: string
  quantity: number
  productId: string  // shopify_id as string
  fromBundle: boolean
}

export interface OrderNeed { orderNumber: number; needed: number }
export type Pins = Record<number, number>  // order number -> jars set aside
export type BundleComponents = Record<string, { shopifyId: string; title: string; quantity: number }[]>

// Turns an order's line items into jars per product, opening up bundles and merging repeats.
export function expandItems(rawItems: LineItem[], titleToId: Record<string, string>, bundles: BundleComponents): ExpandedItem[] {
  const map: Record<string, ExpandedItem> = {}
  function add(entry: ExpandedItem) {
    if (map[entry.productId]) map[entry.productId].quantity += entry.quantity
    else map[entry.productId] = { ...entry }
  }
  for (const item of rawItems) {
    const qty = item.fulfillable_quantity ?? item.quantity ?? 0
    if (!qty) continue
    const hasBundleProps = item.properties?.some(p => !p.name.startsWith('_'))
    if (hasBundleProps && item.properties) {
      // Build-A-Bundle style: components listed as line item properties
      for (const prop of item.properties) {
        if (prop.name.startsWith('_')) continue
        const propQty = parseInt(prop.value)
        if (!propQty) continue
        add({ title: prop.name, variantTitle: null, sku: '', price: item.price, quantity: propQty, productId: titleToId[prop.name] ?? '', fromBundle: true })
      }
    } else if (bundles[String(item.product_id)]) {
      // Fixed bundle product: expand into its defined components
      for (const comp of bundles[String(item.product_id)]) {
        add({ title: comp.title, variantTitle: null, sku: '', price: item.price, quantity: comp.quantity * qty, productId: comp.shopifyId, fromBundle: true })
      }
    } else {
      add({ title: item.title, variantTitle: item.variant_title, sku: item.sku, price: item.price, quantity: qty, productId: String(item.product_id), fromBundle: false })
    }
  }
  return Object.values(map)
}

export async function loadBundles(db: Client): Promise<BundleComponents> {
  const rows = (await db.execute({ sql: `
    SELECT pbc.bundle_shopify_id, pbc.component_shopify_id, pbc.quantity, sp.title AS component_title
    FROM product_bundle_components pbc
    JOIN shopify_products sp ON sp.shopify_id = pbc.component_shopify_id
  `, args: [] })).rows as unknown as { bundle_shopify_id: string; component_shopify_id: string; quantity: number; component_title: string }[]
  const map: BundleComponents = {}
  for (const r of rows) (map[r.bundle_shopify_id] ??= []).push({ shopifyId: r.component_shopify_id, title: r.component_title, quantity: r.quantity })
  return map
}

/**
 * Splits the jars on hand across orders (pass them oldest first). Jars already set aside for an order stay
 * with it, including ones moved there by Reassign. Whatever is left fills the other needs, oldest first.
 */
export function allocate(orders: OrderNeed[], onHand: number, pinned: Pins): Pins {
  const result: Pins = {}
  let left = Math.max(0, onHand)
  for (const o of orders) {
    const give = Math.max(0, Math.min(pinned[o.orderNumber] ?? 0, o.needed, left))
    result[o.orderNumber] = give
    left -= give
  }
  for (const o of orders) {
    const give = Math.min(o.needed - result[o.orderNumber], left)
    result[o.orderNumber] += give
    left -= give
  }
  return result
}

export async function readPins(db: Client): Promise<Record<string, Pins>> {
  const rows = (await db.execute({ sql: `
    SELECT shopify_product_id, order_number, SUM(qty) as qty
    FROM pack_assignments GROUP BY shopify_product_id, order_number
  `, args: [] })).rows as unknown as { shopify_product_id: string; order_number: number; qty: number }[]
  const pins: Record<string, Pins> = {}
  for (const r of rows) (pins[r.shopify_product_id] ??= {})[r.order_number] = r.qty
  return pins
}

// One product's open orders (oldest first) and who holds its jars right now.
export async function currentAllocation(db: Client, productId: string): Promise<{ orders: OrderNeed[]; current: Pins }> {
  const products = (await db.execute({ sql: `SELECT shopify_id, title, inventory_quantity, status FROM shopify_products`, args: [] })).rows as unknown as { shopify_id: string; title: string; inventory_quantity: number; status: string | null }[]
  const titleToId: Record<string, string> = {}
  for (const p of products) if (p.status !== 'archived') titleToId[p.title] = p.shopify_id
  const bundles = await loadBundles(db)

  const rows = (await db.execute({ sql: `
    SELECT order_number, line_items FROM shopify_orders
    WHERE fulfillment_status IS NULL OR fulfillment_status IN ('unfulfilled','partial')
    ORDER BY created_at ASC
  `, args: [] })).rows as unknown as { order_number: number; line_items: string }[]

  const orders: OrderNeed[] = []
  for (const o of rows) {
    let items: LineItem[] = []
    try { items = JSON.parse(o.line_items) } catch { continue }
    const needed = expandItems(items, titleToId, bundles).find(i => i.productId === productId)?.quantity ?? 0
    if (needed > 0) orders.push({ orderNumber: o.order_number, needed })
  }

  const onHand = products.find(p => p.shopify_id === productId)?.inventory_quantity ?? 0
  const pins = (await readPins(db))[productId] ?? {}
  return { orders, current: allocate(orders, onHand, pins) }
}

// Replaces a product's saved assignments in one transaction.
export async function savePins(db: Client, productId: string, pins: Pins) {
  await db.batch([
    { sql: `DELETE FROM pack_assignments WHERE shopify_product_id = ?`, args: [productId] },
    ...Object.entries(pins)
      .filter(([, qty]) => qty > 0)
      .map(([orderNumber, qty]) => ({ sql: `INSERT INTO pack_assignments (shopify_product_id, order_number, qty) VALUES (?, ?, ?)`, args: [productId, Number(orderNumber), qty] })),
  ], 'write')
}
