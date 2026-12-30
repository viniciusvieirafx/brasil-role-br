import { NextRequest, NextResponse } from 'next/server'
import { kvSet } from '@/lib/kv'
import { verifyToken, COOKIE_NAME } from '@/lib/adminAuth'

// Importa o backup dos VIPs para o Redis
// Body: array de { id, vence, nick? }

export async function POST(req: NextRequest) {
  // Apenas admin autenticado (cookie do painel /controle)
  const token = req.cookies.get(COOKIE_NAME)?.value
  if (!token || !verifyToken(token)) {
    return NextResponse.json({ error: 'Unauthorized — acesso restrito ao painel admin' }, { status: 401 })
  }

  const roleId = process.env.DISCORD_VIP_ROLE_ID!
  const body: { id: string; vence: string; nick?: string }[] = await req.json()

  if (!Array.isArray(body)) {
    return NextResponse.json({ error: 'Body deve ser um array' }, { status: 400 })
  }

  const results: { id: string; status: string }[] = []

  for (const entry of body) {
    if (!entry.id || !entry.vence) {
      results.push({ id: entry.id ?? '?', status: 'ignorado (sem id ou vence)' })
      continue
    }

    await kvSet(`vip:${entry.id}`, JSON.stringify({
      expiresAt: entry.vence,
      roleId,
    }))

    results.push({ id: entry.id, status: 'importado' })
  }

  console.log(`[import-vips] ${results.length} entradas processadas`)
  return NextResponse.json({ imported: results.length, results })
}
