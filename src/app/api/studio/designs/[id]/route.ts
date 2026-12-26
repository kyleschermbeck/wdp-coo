import { NextRequest, NextResponse } from 'next/server'
import { studioDb } from '@/lib/studioDb'

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = await studioDb()
  await db.execute({ sql: `DELETE FROM studio_designs WHERE id = ?`, args: [Number(id)] })
  return NextResponse.json({ ok: true })
}
