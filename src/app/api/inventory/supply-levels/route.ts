import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { openJars } from '@/lib/openJars'
import { monthlyJars } from '@/lib/monthlyUse'

interface SupplyRow {
  id: number
  name: string
  vendor: string | null
  order_url: string | null
  package_weight: number | null
  package_extra_oz: number | null
  oz_per_tbsp: number | null
  package_cost: number | null
  containers_on_hand: number
  category: string
  active: number
  updated_at: string | null
}

interface IngredientRow {
  supply_id: number
  shopify_product_id: string
  tbsp: number
}

interface ProductStock {
  shopify_id: string
  inventory_quantity: number
}


export async function GET() {
  const db = await getDb()

  const supplies = (await db.execute({sql: `SELECT id, name, vendor, order_url, package_weight, package_extra_oz,
            oz_per_tbsp, package_cost, containers_on_hand, category, active, updated_at
     FROM supplies WHERE category = 'product' AND active = 1
     ORDER BY name`, args: []})).rows as unknown as SupplyRow[]

  // Get current inventory quantities to compute jars still to pack
  const products = (await db.execute({sql: `SELECT shopify_id, inventory_quantity FROM shopify_products WHERE status != 'archived'`, args: []})).rows as unknown as ProductStock[]

  const stockMap: Record<string, number> = {}
  for (const p of products) stockMap[p.shopify_id] = p.inventory_quantity

  // jars still to pack = max(0, needed - on_hand); inventoryQty IS the absolute jar count
  const jarsToPack: Record<string, number> = {}
  for (const [pid, needed] of Object.entries(await openJars())) {
    jarsToPack[pid] = Math.max(0, needed - Math.max(0, stockMap[pid] ?? 0))
  }

  // All ingredients for all products
  const ingredients = (await db.execute({sql: `SELECT pi.supply_id, pi.shopify_product_id, pi.tbsp
     FROM product_ingredients pi`, args: []})).rows as unknown as IngredientRow[]

  // Compute tbsp still needed per supply (based on jars still to pack)
  const tbspNeeded: Record<number, number> = {}
  for (const ing of ingredients) {
    const jars = jarsToPack[ing.shopify_product_id] ?? 0
    if (!jars) continue
    tbspNeeded[ing.supply_id] = (tbspNeeded[ing.supply_id] ?? 0) + jars * ing.tbsp
  }

  const monthly = await monthlyJars(db)
  const tbspMonthly: Record<number, number> = {}
  for (const ing of ingredients) tbspMonthly[ing.supply_id] = (tbspMonthly[ing.supply_id] ?? 0) + (monthly[ing.shopify_product_id] ?? 0) * ing.tbsp

  const result = supplies.map(s => {
    const totalOz = (s.package_weight ?? 0) * 16 + (s.package_extra_oz ?? 0)
    const tbspPerContainer = (totalOz > 0 && s.oz_per_tbsp) ? totalOz / s.oz_per_tbsp : null
    const tbspOnHand = tbspPerContainer != null ? (s.containers_on_hand ?? 0) * tbspPerContainer : null
    const needed = tbspNeeded[s.id] ?? 0
    const missingData = tbspPerContainer == null

    return {
      id: s.id,
      name: s.name,
      vendor: s.vendor,
      order_url: s.order_url,
      package_cost: s.package_cost,
      containers_on_hand: s.containers_on_hand ?? 0,
      tbsp_per_container: tbspPerContainer,
      tbsp_on_hand: tbspOnHand,
      tbsp_needed: needed,
      tbsp_monthly: tbspMonthly[s.id] ?? 0,
      missing_data: missingData,
      updated_at: s.updated_at ?? null,
    }
  })

  return NextResponse.json(result)
}
