/**
 * Autenticação e rate-limit para as rotas VRC (chamadas pelo mapa do VRChat).
 *
 * - Aceita chave atual (VRC_LIST_API_KEY) e chave anterior (VRC_LIST_API_KEY_OLD)
 *   para permitir rotação sem downtime.
 * - Rate limit por IP com janela deslizante (60 req / 5 min).
 *   Usa IP individual, sem bloquear toda a rede compartilhada.
 * - Logs nunca incluem o valor da chave.
 */

import { NextRequest, NextResponse } from 'next/server'

// ── Rate limiter em memória ──────────────────────────────────────────────────
const hits = new Map<string, { count: number; resetAt: number }>()
const MAX_REQUESTS = 60
const WINDOW_MS = 5 * 60 * 1000 // 5 min

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  )
}

function rateLimit(ip: string): { allowed: boolean; retryAfter?: number } {
  const now = Date.now()
  const entry = hits.get(ip)
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS })
    return { allowed: true }
  }
  if (entry.count >= MAX_REQUESTS) {
    return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) }
  }
  entry.count++
  return { allowed: true }
}

// Limpa entradas expiradas a cada 10 min para não vazar memória
setInterval(() => {
  const now = Date.now()
  for (const [ip, entry] of hits) {
    if (entry.resetAt < now) hits.delete(ip)
  }
}, 10 * 60 * 1000).unref?.()

// ── Validação de chave (dual-key) ───────────────────────────────────────────

function isValidKey(key: string): boolean {
  const current = process.env.VRC_LIST_API_KEY
  const old = process.env.VRC_LIST_API_KEY_OLD

  if (!current) return false // chave não configurada = bloqueia tudo
  if (key === current) return true
  if (old && key === old) return true
  return false
}

// ── Middleware combinado ─────────────────────────────────────────────────────

export function validateVrcRequest(req: NextRequest): NextResponse | null {
  const ip = getClientIp(req)

  // Rate limit
  const rl = rateLimit(ip)
  if (!rl.allowed) {
    return new NextResponse('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60) },
    })
  }

  // Chave
  const key = req.nextUrl.searchParams.get('key')
  if (!key || !isValidKey(key)) {
    console.log(`[vrc-auth] Acesso negado — ip=${ip}`)
    return new NextResponse('Unauthorized', { status: 401 })
  }

  return null // OK
}
