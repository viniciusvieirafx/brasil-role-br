import { NextRequest, NextResponse } from 'next/server'
import { verifyToken, COOKIE_NAME } from '@/lib/adminAuth'

export async function GET(req: NextRequest) {
  // Apenas admin autenticado (cookie do painel /controle)
  const token = req.cookies.get(COOKIE_NAME)?.value
  if (!token || !verifyToken(token)) {
    return NextResponse.json({ error: 'Unauthorized — acesso restrito ao painel admin' }, { status: 401 })
  }

  const guildId  = process.env.DISCORD_GUILD_ID!
  const botToken = process.env.DISCORD_BOT_TOKEN!
  const vip1     = process.env.DISCORD_VIP_ROLE_ID  ?? '(nao definido)'
  const vip2     = process.env.DISCORD_VIP2_ROLE_ID ?? '(nao definido)'
  const vip3     = process.env.DISCORD_VIP3_ROLE_ID ?? '(nao definido)'

  const res = await fetch(
    `https://discord.com/api/v10/guilds/${guildId}/members?limit=100`,
    { headers: { Authorization: `Bot ${botToken}` } }
  )

  if (!res.ok) {
    const err = await res.text()
    return NextResponse.json({ error: `Discord API ${res.status}: ${err}` }, { status: 500 })
  }

  const members: any[] = await res.json()

  const vipRoles = [vip1, vip2, vip3].filter(r => r !== '(nao definido)')
  const vipMembers = members.filter(m =>
    Array.isArray(m.roles) && m.roles.some((r: string) => vipRoles.includes(r))
  )

  const result = {
    total_members_fetched: members.length,
    vip_members_found: vipMembers.length,
    members: vipMembers.map(m => ({
      discord_id:   m.user?.id,
      username:     m.user?.username,
      global_name:  m.user?.global_name,
      server_nick:  m.nick,
      has_vip1:     m.roles?.includes(vip1),
      has_vip2:     m.roles?.includes(vip2),
      has_vip3:     m.roles?.includes(vip3),
    }))
  }

  return NextResponse.json(result, { status: 200 })
}
