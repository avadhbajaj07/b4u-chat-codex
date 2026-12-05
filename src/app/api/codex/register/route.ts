import { allowedRedirect, limit, oauthError, registerClient } from '@/lib/codex/oauth'

export async function POST(request: Request) {
  if (!limit(request, 'register')) return oauthError('slow_down', 429)
  const input = await request.json().catch(() => null)
  const uris: unknown = input?.redirect_uris
  if (!Array.isArray(uris) || !uris.length || uris.length > 4 ||
      !uris.every(uri => typeof uri === 'string' && uri.length <= 300 && allowedRedirect(uri))) {
    return oauthError('invalid_redirect_uri')
  }
  if (input.token_endpoint_auth_method && input.token_endpoint_auth_method !== 'none') {
    return oauthError('invalid_client_metadata')
  }
  return Response.json({
    client_id: registerClient(uris), redirect_uris: uris, client_name: 'Codex',
    token_endpoint_auth_method: 'none', response_types: ['code'],
    grant_types: ['authorization_code', 'refresh_token'],
  }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
}
