import { limit, oauthError, revokeClientToken } from '@/lib/codex/oauth'

export async function POST(request: Request) {
  if (!limit(request, 'revoke')) return oauthError('slow_down', 429)
  const input = new URLSearchParams(await request.text())
  await revokeClientToken(input.get('client_id') ?? '', input.get('token') ?? '')
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
}
