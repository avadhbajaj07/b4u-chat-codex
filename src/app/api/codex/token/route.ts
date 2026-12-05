import { exchange, limit, oauthError } from '@/lib/codex/oauth'

export async function POST(request: Request) {
  if (!limit(request, 'token')) return oauthError('slow_down', 429)
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return oauthError('invalid_request')
  }
  return exchange(new URLSearchParams(await request.text()))
}
