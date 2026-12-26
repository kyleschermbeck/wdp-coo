import { GET as getPackQueue } from '@/app/api/inventory/pack-queue/route'

/**
 * Jars still on open orders, by product, taken from the Queue tab's own numbers so bundles and Build A Bundle
 * orders are expanded into their blends. Every supply table starts from this.
 */
export async function openJars(): Promise<Record<string, number>> {
  const queue = await (await getPackQueue()).json() as { rows?: { shopifyId: string; jars: number }[] }
  const jars: Record<string, number> = {}
  for (const r of queue.rows ?? []) if (r.shopifyId) jars[r.shopifyId] = (jars[r.shopifyId] ?? 0) + r.jars
  return jars
}
