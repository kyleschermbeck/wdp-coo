import { NextRequest, NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { openJars } from '@/lib/openJars'

interface IngredientRow {
  shopify_product_id: string
  title: string
  tbsp: number
}

interface ProductStock {
  shopify_id: string
  inventory_quantity: number
}


export async function GET(_: NextRequest, { params }: { params: Promise<{ supplyId: string }> }) {
  const { supplyId } = await params
  const db = await getDb()

  const supply = ((await db.execute({sql: `SELECT id, name FROM supplies WHERE id = ?`, args: [parseInt(supplyId)]})).rows[0]) as unknown as { id: number; name: string } | undefined
  if (!supply) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // All products that use this supply
  const rows = (await db.execute({sql: `
    SELECT pi.shopify_product_id, sp.title, pi.tbsp
    FROM product_ingredients pi
    JOIN shopify_products sp ON sp.shopify_id = pi.shopify_product_id
    WHERE pi.supply_id = ?
    ORDER BY sp.title
  `, args: [parseInt(supplyId)]})).rows as unknown as IngredientRow[]

  if (rows.length === 0) return NextResponse.json({ supply: supply.name, items: [] })

  const products = (await db.execute({sql: `SELECT shopify_id, inventory_quantity FROM shopify_products WHERE status != 'archived'`, args: []})).rows as unknown as ProductStock[]
  const stockMap: Record<string, number> = {}
  for (const p of products) stockMap[p.shopify_id] = p.inventory_quantity

  const jarsToPack: Record<string, number> = {}
  for (const [pid, needed] of Object.entries(await openJars())) {
    jarsToPack[pid] = Math.max(0, needed - Math.max(0, stockMap[pid] ?? 0))
  }

  const items = rows
    .map(r => {
      const jars = jarsToPack[r.shopify_product_id] ?? 0
      return {
        blend: r.title,
        jars,
        tbspPerJar: r.tbsp,
        totalTbsp: jars * r.tbsp,
      }
    })
    .filter(r => r.jars > 0)
    .sort((a, b) => b.totalTbsp - a.totalTbsp)

  return NextResponse.json({ supply: supply.name, items })
}
